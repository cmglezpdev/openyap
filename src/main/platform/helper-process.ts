import { createInterface } from 'node:readline'
import type { Readable, Writable } from 'node:stream'
import { z } from 'zod'

export const pasteResult = z.object({
  bundleId: z.string(), appName: z.string(), windowTitle: z.string().nullable(), documentUrl: z.string().nullable(),
}).strict()
const reply = z.discriminatedUnion('ok', [
  z.object({ id: z.number().int(), ok: z.literal(true), read: z.boolean(), result: pasteResult }).strict(),
  z.object({ id: z.number().int().nullable(), ok: z.literal(false), error: z.object({
    code: z.enum(['accessibility-denied', 'no-focused-app', 'unknown-command', 'bad-request']), message: z.string(),
  }).strict() }).strict(),
])
type HelperChild = {
  stdin: Writable
  stdout: Readable
  stderr: Readable
  kill(): unknown
  once(event: 'error', listener: (error: Error) => void): unknown
  once(event: 'exit', listener: (code: number | null, signal: NodeJS.Signals | null) => void): unknown
}
type Pasted = { result: z.infer<typeof pasteResult>; read: boolean }
type Pending = { id: number; text: string; retries: number; resolve(value: Pasted): void; reject(error: Error): void }
type State =
  | { kind: 'stopped' }
  | { kind: 'running'; child: HelperChild }
  | { kind: 'failed'; error: Error }

export function createHelperProcess({ spawn }: { spawn(): HelperChild }) {
  let state: State = { kind: 'stopped' }
  const currentState = (): State => state
  let nextId = 1
  const pending = new Map<number, Pending>()
  function fail(error: Error): void {
    const before = state
    state = { kind: 'failed', error }
    for (const request of pending.values()) request.reject(error)
    pending.clear()
    if (before.kind === 'running') before.child.kill()
  }
  function send(request: Pending): void {
    if (state.kind !== 'running') return
    state.child.stdin.write(`${JSON.stringify({ id: request.id, command: 'paste', text: request.text })}\n`)
  }
  function start(): void {
    let child: HelperChild
    try { child = spawn() } catch (error) { fail(error instanceof Error ? error : new Error(String(error))); return }
    state = { kind: 'running', child }
    child.stderr.resume()
    // A broken stdin is followed by exit, which owns restart and exit reporting.
    child.stdin.on('error', () => {})
    const lines = createInterface({ input: child.stdout })
    lines.on('line', line => {
      if (state.kind !== 'running' || state.child !== child) return
      try {
        const value = reply.parse(JSON.parse(line))
        const request = value.id === null ? undefined : pending.get(value.id)
        if (!request) throw new Error(`Unexpected helper reply id ${value.id}`)
        pending.delete(request.id)
        if (value.ok) {
          for (const remaining of pending.values()) remaining.retries = 0
          request.resolve({ result: value.result, read: value.read })
        } else request.reject(new Error(`${value.error.code}: ${value.error.message}`))
      } catch (error) { fail(new Error(`Malformed helper reply: ${error instanceof Error ? error.message : String(error)}`)) }
    })
    child.once('error', error => { if (state.kind === 'running' && state.child === child) fail(error) })
    child.once('exit', (code, signal) => {
      lines.close()
      if (state.kind !== 'running' || state.child !== child) return
      const error = new Error(`Helper exited with ${signal ? `signal ${signal}` : `code ${code}`}`)
      if ([...pending.values()].some(request => request.retries >= 1)) { fail(error); return }
      state = { kind: 'stopped' }
      if (pending.size === 0) return
      for (const request of pending.values()) request.retries++
      start()
      for (const request of pending.values()) send(request)
    })
  }
  start()
  return {
    paste(text: string): Promise<Pasted> {
      if (state.kind !== 'running') start()
      const current = currentState()
      if (current.kind === 'failed') return Promise.reject(current.error)
      return new Promise((resolve, reject) => {
        const request = { id: nextId++, text, retries: 0, resolve, reject }
        pending.set(request.id, request)
        send(request)
      })
    },
    dispose(): void { fail(new Error('Helper disposed')) },
  }
}
