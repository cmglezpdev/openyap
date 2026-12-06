import { BrowserWindow, session, systemPreferences } from 'electron'
import type { Session } from 'electron'
import { expect, test, vi } from 'vitest'
import { installPermissions } from './permissions'

vi.mock('electron', () => {
  const handlers = () => ({
    setPermissionCheckHandler: vi.fn(),
    setPermissionRequestHandler: vi.fn(),
  })

  const session = handlers()

  return {
    app: { commandLine: { hasSwitch: () => false } },
    session: { defaultSession: handlers() },
    systemPreferences: { askForMediaAccess: vi.fn(async () => true) },
    BrowserWindow: class {
      isDestroyed = () => false
      webContents = { session, getURL: () => '', isDestroyed: () => false }
    },
  }
})

type Check = NonNullable<Parameters<Session['setPermissionCheckHandler']>[0]>
type Request = NonNullable<Parameters<Session['setPermissionRequestHandler']>[0]>

function setup() {
  const pill = new BrowserWindow()
  const first = new BrowserWindow()
  const unrelated = new BrowserWindow()
  let main: BrowserWindow | null = first

  vi.spyOn(pill.webContents, 'getURL').mockReturnValue('file:///app/pill/index.html')
  vi.spyOn(first.webContents, 'getURL').mockReturnValue('file:///app/app/index.html#cleanup')
  vi.mocked(pill.webContents.session.setPermissionCheckHandler).mockClear()
  vi.mocked(pill.webContents.session.setPermissionRequestHandler).mockClear()
  installPermissions(pill, () => main)

  const check: Check | null | undefined = vi.mocked(
    pill.webContents.session.setPermissionCheckHandler,
  ).mock.calls[0]?.[0]

  const request: Request | null | undefined = vi.mocked(
    pill.webContents.session.setPermissionRequestHandler,
  ).mock.calls[0]?.[0]

  if (!check || !request) throw new Error('Permission handlers were not installed')

  return {
    pill,
    first,
    unrelated,
    check,
    request,
    setMain: (next: BrowserWindow | null) => {
      main = next
    },
  }
}

test('one permission pair allows only audio for the pill or the current main page and main frame', () => {
  const { pill, first, unrelated, check, setMain } = setup()

  const appDetails = {
    isMainFrame: true,
    mediaType: 'audio',
    requestingUrl: 'file:///app/app/index.html#speech',
  } as const

  expect(vi.mocked(pill.webContents.session.setPermissionCheckHandler)).toHaveBeenCalledTimes(1)
  expect(vi.mocked(pill.webContents.session.setPermissionRequestHandler)).toHaveBeenCalledTimes(1)
  expect(check(first.webContents, 'media', '', appDetails)).toBe(true)

  expect(
    check(pill.webContents, 'media', '', {
      ...appDetails,
      requestingUrl: pill.webContents.getURL(),
    }),
  ).toBe(true)

  expect(check(unrelated.webContents, 'media', '', appDetails)).toBe(false)
  expect(check(null, 'media', '', appDetails)).toBe(false)
  expect(check(first.webContents, 'notifications', '', appDetails)).toBe(false)
  expect(check(first.webContents, 'media', '', { ...appDetails, isMainFrame: false })).toBe(false)
  expect(check(first.webContents, 'media', '', { ...appDetails, mediaType: 'video' })).toBe(false)

  expect(
    check(first.webContents, 'media', '', {
      ...appDetails,
      requestingUrl: 'https://evil.example/app/index.html#cleanup',
    }),
  ).toBe(false)

  expect(
    check(first.webContents, 'media', '', {
      ...appDetails,
      requestingUrl: 'file:///app/app/index.html?untrusted=1#cleanup',
    }),
  ).toBe(false)

  expect(check(first.webContents, 'media', '', { isMainFrame: true, mediaType: 'audio' })).toBe(
    false,
  )

  setMain(null)
  expect(check(first.webContents, 'media', '', appDetails)).toBe(false)
  setMain(unrelated)
  vi.spyOn(unrelated.webContents, 'getURL').mockReturnValue('file:///app/app/index.html#keys')
  expect(check(first.webContents, 'media', '', appDetails)).toBe(false)
  expect(check(unrelated.webContents, 'media', '', appDetails)).toBe(true)
  vi.spyOn(unrelated, 'isDestroyed').mockReturnValue(true)
  expect(check(unrelated.webContents, 'media', '', appDetails)).toBe(false)
})

test('permission requests deny mixed media, subframes, wrong pages, and unrelated contents', async () => {
  const { first, unrelated, request } = setup()

  const details = {
    isMainFrame: true,
    requestingUrl: 'file:///app/app/index.html#cleanup',
    mediaTypes: ['audio'],
  } satisfies Electron.MediaAccessPermissionRequest

  const callback = vi.fn()

  request(first.webContents, 'media', callback, details)
  await vi.waitFor(() => expect(callback).toHaveBeenCalledWith(true))

  for (const invalid of [
    { ...details, isMainFrame: false },
    { ...details, requestingUrl: 'file:///app/pill/index.html' },
    { ...details, mediaTypes: ['audio', 'video'] },
    { ...details, mediaTypes: ['video'] },
    { ...details, mediaTypes: [] },
    { isMainFrame: true, requestingUrl: details.requestingUrl },
  ] satisfies Electron.MediaAccessPermissionRequest[]) {
    callback.mockClear()
    request(first.webContents, 'media', callback, invalid)
    expect(callback).toHaveBeenCalledWith(false)
  }

  callback.mockClear()
  request(unrelated.webContents, 'media', callback, details)
  expect(callback).toHaveBeenCalledWith(false)
})

test('only the main app page may write the clipboard, and no page may read it', () => {
  const { pill, first, unrelated, check, request } = setup()
  const details = { isMainFrame: true, requestingUrl: 'file:///app/app/index.html#dictionary' }
  const write = 'clipboard-sanitized-write'

  const asked = (sender: Electron.WebContents, permission: typeof write | 'clipboard-read') => {
    const callback = vi.fn()

    request(sender, permission, callback, details)

    return callback.mock.calls[0]?.[0] as unknown
  }

  expect(check(first.webContents, write, '', details)).toBe(true)
  expect(asked(first.webContents, write)).toBe(true)
  expect(check(first.webContents, write, '', { ...details, isMainFrame: false })).toBe(false)
  expect(check(unrelated.webContents, write, '', details)).toBe(false)
  expect(asked(unrelated.webContents, write)).toBe(false)
  expect(asked(first.webContents, 'clipboard-read')).toBe(false)

  expect(
    check(pill.webContents, write, '', { ...details, requestingUrl: pill.webContents.getURL() }),
  ).toBe(false)
})

test('macOS microphone requests ask for media access and return refusals and errors as denied', async () => {
  const platform = process.platform

  Object.defineProperty(process, 'platform', { value: 'darwin' })
  vi.mocked(systemPreferences.askForMediaAccess).mockClear()

  try {
    const { first, request } = setup()

    const details = {
      isMainFrame: true,
      requestingUrl: first.webContents.getURL(),
      mediaTypes: ['audio'],
    } satisfies Electron.MediaAccessPermissionRequest

    const callback = vi.fn()

    vi.mocked(systemPreferences.askForMediaAccess).mockResolvedValueOnce(false)
    request(first.webContents, 'media', callback, details)
    expect(systemPreferences.askForMediaAccess).toHaveBeenCalledExactlyOnceWith('microphone')
    await vi.waitFor(() => expect(callback).toHaveBeenCalledExactlyOnceWith(false))
    callback.mockClear()
    vi.mocked(systemPreferences.askForMediaAccess).mockRejectedValueOnce(new Error('Denied'))
    request(first.webContents, 'media', callback, details)
    await vi.waitFor(() => expect(callback).toHaveBeenCalledExactlyOnceWith(false))
  } finally {
    Object.defineProperty(process, 'platform', { value: platform })
  }
})

test('the app window session gets the same handlers as the pill session', () => {
  vi.mocked(session.defaultSession.setPermissionCheckHandler).mockClear()
  vi.mocked(session.defaultSession.setPermissionRequestHandler).mockClear()

  const { pill, check, request } = setup()

  expect(session.defaultSession).not.toBe(pill.webContents.session)
  expect(vi.mocked(session.defaultSession.setPermissionCheckHandler).mock.calls[0]?.[0]).toBe(check)

  expect(vi.mocked(session.defaultSession.setPermissionRequestHandler).mock.calls[0]?.[0]).toBe(
    request,
  )
})
