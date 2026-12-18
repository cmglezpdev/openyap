import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { z } from 'zod'
import type { Notch } from '@shared/pill'
import { hotkeyEventSchema } from '@shared/hotkeys'
import type { HotkeyAction, HotkeyEvent, Hotkeys } from '@shared/hotkeys'
import { errorMessage } from '@shared/lib/error-message'
import { log } from '@main/app/log'
import { platformErrors } from './errors'

export const pasteResult = z
  .object({
    bundleId: z.string(),
    appName: z.string(),
    windowTitle: z.string().nullable(),
    documentUrl: z.string().nullable(),
  })
  .strict()

export const notchReply = z
  .object({
    id: z.number().int(),
    ok: z.literal(true),
    notches: z.array(
      z
        .object({
          displayId: z.number().int(),
          left: z.number().finite().nonnegative(),
          width: z.number().finite().positive(),
          height: z.number().finite().positive(),
        })
        .strict(),
    ),
  })
  .strict()

const reply = z.union([
  notchReply,
  z
    .object({ id: z.number().int(), ok: z.literal(true), read: z.boolean(), result: pasteResult })
    .strict(),
  z.object({ id: z.number().int(), ok: z.literal(true) }).strict(),
  z
    .object({
      id: z.number().int().nullable(),
      ok: z.literal(false),
      error: z
        .object({
          code: z.enum([
            'accessibility-denied',
            'no-focused-app',
            'unknown-command',
            'bad-request',
            'media-unavailable',
            'media-failed',
          ]),
          message: z.string(),
        })
        .strict(),
    })
    .strict(),
])

const hotkeyLine = hotkeyEventSchema.extend({ event: z.literal('hotkey') }).strict()
const message = z.union([reply, hotkeyLine])

export const crashBudgetResetMs = 10_000

type HelperChild = {
  stdin: Writable
  stdout: Readable
  stderr: Readable
  kill(): unknown
  once(event: 'error', listener: (error: Error) => void): unknown
  once(
    event: 'exit',
    listener: (code: number | null, signal: NodeJS.Signals | null) => void,
  ): unknown
}

type Pasted = { result: z.infer<typeof pasteResult>; read: boolean }

type Pending = { id: number; reject(error: Error): void } & (
  | { command: 'paste'; text: string; unsent?: boolean; resolve(value: Pasted): void }
  | { command: 'settle'; resolve(): void }
  | { command: 'notches'; resolve(value: readonly Notch[] | null): void }
  | { command: 'media'; action: 'pause' | 'play'; resolve(): void }
)

type State =
  | { kind: 'stopped' }
  | { kind: 'running'; child: HelperChild; startedAt: number }
  | { kind: 'failed'; error: Error }

export function createHelperProcess({
  spawn,
  now = Date.now,
}: {
  spawn(): HelperChild
  now?(): number
}) {
  let state: State = { kind: 'stopped' }
  const currentState = (): State => state
  let nextId = 1
  let hotkeys: Hotkeys | null = null
  let restarts = 0
  const pending = new Map<number, Pending>()
  const acks = new Set<number>()
  const expired = new Set<number>()
  const listeners = new Set<(event: HotkeyEvent) => void>()
  const down = new Set<HotkeyAction>()

  function notify(event: HotkeyEvent): void {
    if (event.phase === 'down') down.add(event.action)
    else down.delete(event.action)

    for (const listener of [...listeners]) {
      try {
        listener(event)
      } catch {
        continue
      }
    }
  }

  // A new helper starts with no key held, so a shortcut held when the old one died would never see its up.
  function releaseHeld(): void {
    for (const action of [...down])
      notify({ action, phase: 'cancel', at: Number(process.hrtime.bigint()) / 1e6 })
  }

  function fail(error: Error): void {
    const before = state

    state = { kind: 'failed', error }
    restarts = 0
    releaseHeld()
    for (const request of pending.values()) request.reject(error)
    pending.clear()
    acks.clear()
    if (before.kind === 'running') before.child.kill()
  }

  // Only dispose stops the helper on purpose. Every other failure goes in the log.
  function broke(error: Error): void {
    log.error('The macOS helper failed', error)
    fail(error)
  }

  function write(child: HelperChild, request: object, onError?: () => void): void {
    child.stdin.write(`${JSON.stringify(request)}\n`, (error) => {
      if (error) onError?.()
    })
  }

  function send(request: Pending): void {
    if (state.kind !== 'running') return

    const { id, command } = request

    switch (request.command) {
      case 'paste':
        request.unsent = false

        write(state.child, { id, command, text: request.text }, () => {
          request.unsent = true
        })

        break
      case 'media':
        write(state.child, { id, command, action: request.action })
        break
      case 'notches':
      case 'settle':
        write(state.child, { id, command })
        break
    }
  }

  function sendHotkeys(): void {
    if (state.kind !== 'running') return

    const id = nextId++

    acks.add(id)
    write(state.child, { id, command: 'hotkeys', hotkeys })
  }

  function start(): void {
    let child: HelperChild

    try {
      child = spawn()
    } catch (error) {
      broke(error instanceof Error ? error : new Error(String(error)))

      return
    }

    state = { kind: 'running', child, startedAt: now() }
    child.stderr.resume()
    // A broken stdin is followed by exit, which owns restart and exit reporting.
    child.stdin.on('error', () => {})
    if (hotkeys) sendHotkeys()

    const lines = createInterface({ input: child.stdout })

    lines.on('line', (line) => {
      if (state.kind !== 'running' || state.child !== child) return

      try {
        const value = message.parse(JSON.parse(line))

        if ('event' in value) {
          notify({ action: value.action, phase: value.phase, at: value.at })

          return
        }
        if (value.id !== null && expired.delete(value.id)) return
        if (value.id !== null && acks.delete(value.id)) {
          if (!value.ok) throw platformErrors.hotkeysRejected(value.error.code, value.error.message)

          return
        }

        const request = value.id === null ? undefined : pending.get(value.id)

        if (!request) throw platformErrors.unexpectedReply(value.id)
        if (
          value.ok &&
          ('result' in value !== (request.command === 'paste') ||
            'notches' in value !== (request.command === 'notches'))
        )
          throw platformErrors.replyMismatch(value.id, request.command)

        pending.delete(request.id)

        if (!value.ok) request.reject(platformErrors.refused(value.error.code, value.error.message))
        else {
          restarts = 0
          if (request.command === 'notches') {
            if ('notches' in value) request.resolve(value.notches)
          } else if (request.command !== 'paste') request.resolve()
          else if ('result' in value) request.resolve({ result: value.result, read: value.read })
        }
      } catch (error) {
        broke(platformErrors.malformedReply(errorMessage(error)))
      }
    })

    child.once('error', (error) => {
      if (state.kind === 'running' && state.child === child) broke(error)
    })

    child.once('exit', (code, signal) => {
      lines.close()
      if (state.kind !== 'running' || state.child !== child) return

      const error = platformErrors.exited(code, signal)

      releaseHeld()
      if (now() - state.startedAt >= crashBudgetResetMs) restarts = 0
      if (restarts >= 1) {
        broke(error)

        return
      }

      log.warn('The macOS helper exited and will restart', { code, signal })
      state = { kind: 'stopped' }
      acks.clear()

      // A helper that read a paste may have sent Command+V before it died, so only a paste whose write failed goes again.
      for (const request of pending.values()) {
        if (request.command !== 'paste' || request.unsent) continue

        pending.delete(request.id)
        request.reject(error)
      }

      if (pending.size === 0 && !hotkeys) return

      restarts++
      start()
      for (const request of pending.values()) send(request)
    })
  }

  start()

  function request<Value>(
    build: (handlers: {
      id: number
      resolve(value: Value): void
      reject(error: Error): void
    }) => Pending,
  ): Promise<Value> {
    if (state.kind !== 'running') start()

    const current = currentState()

    if (current.kind === 'failed') return Promise.reject(current.error)

    return new Promise((resolve, reject) => {
      const created = build({ id: nextId++, resolve, reject })

      pending.set(created.id, created)
      send(created)
    })
  }

  return {
    async notches(): Promise<readonly Notch[] | null> {
      let timer: ReturnType<typeof setTimeout> | undefined

      try {
        return await request<readonly Notch[] | null>((handlers) => {
          timer = setTimeout(() => {
            pending.delete(handlers.id)
            expired.add(handlers.id)
            handlers.resolve(null)
          }, 1000)

          return { ...handlers, command: 'notches' }
        })
      } catch {
        return null
      } finally {
        clearTimeout(timer)
      }
    },
    paste: (text: string) =>
      request<Pasted>((handlers) => ({ ...handlers, command: 'paste', text })),
    // Resolves once the target read the last paste, or the helper stopped waiting for it.
    settle: () => request<void>((handlers) => ({ ...handlers, command: 'settle' })),
    media: (action: 'pause' | 'play') =>
      request<void>((handlers) => ({ ...handlers, command: 'media', action })),
    setHotkeys(next: Hotkeys | null): void {
      hotkeys = next
      if (state.kind === 'running') sendHotkeys()
      else if (hotkeys) start()
    },
    onHotkey(listener: (event: HotkeyEvent) => void): () => void {
      listeners.add(listener)

      return () => {
        listeners.delete(listener)
      }
    },
    dispose(): void {
      fail(platformErrors.disposed())
    },
  }
}
