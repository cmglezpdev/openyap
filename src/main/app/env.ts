import { microphoneAccess } from '@shared/app-ipc'
import { isAbsolute } from 'node:path'
import { app } from 'electron'
import { z } from 'zod'
import { appErrors } from './errors'
import { log } from './log'

const feedError = 'must be https, or http on localhost.'
const flag = z.literal('1', { error: 'must be 1' })

// Every environment variable the main process reads. A packaged app ignores the ones with
// `packaged: false`, so a stray test override can never change a user's install.
const variables = {
  // Dev only. electron-vite sets it to the dev server that serves the renderer.
  ELECTRON_RENDERER_URL: { schema: z.url({ error: 'must be a URL' }), packaged: false },
  // Dev only. `pnpm dev` points it at the checkout's own folder for settings.json and secrets.json.
  OPENYAP_CONFIG_DIR: {
    schema: z.string().refine(isAbsolute, { error: 'must be an absolute path' }),
    packaged: false,
  },
  // Test only. `1` keeps the app from taking focus, showing a Dock icon or drawing on screen.
  OPENYAP_BACKGROUND: { schema: flag, packaged: true },
  // Test only. `1` prints when the main window is ready to show, then quits. perf:cold-start reads it.
  OPENYAP_PERF: { schema: flag, packaged: true },
  // Test only. `clipboard-only` pastes to the clipboard and stubs hotkeys and media control.
  OPENYAP_PLATFORM: {
    schema: z.enum(['clipboard-only'], { error: 'must be clipboard-only' }),
    packaged: false,
  },
  // Test only. Forces the Accessibility permission. Tests change it in a running app.
  OPENYAP_ACCESSIBILITY: {
    schema: z.enum(['granted', 'denied'], { error: 'must be granted or denied' }),
    packaged: false,
  },
  // Test only. Forces microphone access. Tests change it in a running app.
  OPENYAP_MICROPHONE: {
    schema: z.enum(microphoneAccess.options, {
      error: 'must be not-determined, granted, denied or restricted',
    }),
    packaged: false,
  },
  // Test only. A generic update feed that replaces the GitHub release feed.
  OPENYAP_UPDATE_FEED: {
    schema: z.url({ protocol: /^https?$/, error: feedError }).refine((value) => {
      const url = URL.parse(value)

      return (
        url !== null &&
        (url.protocol === 'https:' || ['127.0.0.1', '[::1]', 'localhost'].includes(url.hostname))
      )
    }, feedError),
    packaged: true,
  },
} satisfies Record<string, { schema: z.ZodType; packaged: boolean }>

// Build time. A release build bakes in the PostHog project key. Every other build leaves it empty.
export const posthogKey = import.meta.env.MAIN_VITE_POSTHOG_KEY ?? ''

type Name = keyof typeof variables

type Env = { readonly [K in Name]: z.output<(typeof variables)[K]['schema']> | undefined }

function read<K extends Name>(name: K): Env[K] {
  const raw = process.env[name]
  const { schema, packaged } = variables[name]

  if (!raw || (!packaged && app.isPackaged)) return undefined

  const result = schema.safeParse(raw)

  if (!result.success) throw appErrors.badVariable(name, result.error.issues[0]?.message)

  return result.data as Env[K]
}

// Each property reads process.env when accessed, so an override a test changes after launch applies.
export const env = Object.defineProperties(
  {},
  Object.fromEntries(
    Object.keys(variables).map((name) => [
      name,
      { get: () => read(name as Name), enumerable: true },
    ]),
  ),
) as Env

// Quit at startup on any bad value. Electron would show an uncaught error in a dialog and keep running.
const problems = Object.keys(variables).flatMap((name) => {
  try {
    read(name as Name)

    return []
  } catch (error) {
    return [(error as Error).message]
  }
})

if (problems.length > 0) {
  log.error(`OpenYap can't start. Fix these environment variables:\n${problems.join('\n')}`)
  process.exit(1)
}
