import { readFile, readdir, stat } from 'node:fs/promises'
import { resolve, join } from 'node:path'
import { expect, test } from '@playwright/test'
import { audioStarted, cleanup, launch, observe, temporaryUserData, windowByTitle } from './helpers'

test('two pill clicks save exactly one microphone recording larger than 1 kB', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)
  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    console.log(`Fake microphone capture, macOS permission status: ${await app.evaluate(({ systemPreferences }) => systemPreferences.getMediaAccessStatus('microphone'))}`)
    await pill.getByRole('button', { name: 'Start recording', exact: true }).click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(1)
    await audioStarted(pill)
    await pill.waitForTimeout(700)
    await pill.screenshot({ path: resolve('docs/evidence/p3-pill-recording.png') })
    await pill.getByRole('button', { name: 'Stop recording' }).click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(0)
    const directory = join(userData, 'recordings')
    const files = await readdir(directory)
    expect(files).toHaveLength(1)
    expect(files[0]).toMatch(/^[a-f0-9-]+\.webm$/)
    const file = join(directory, files[0] ?? '')
    const bytes = (await stat(file)).size
    expect(bytes).toBeGreaterThan(1024)
    console.log(`Saved audio files: ${files.length}; bytes: ${bytes}; WebM header verified below`)
    expect((await readFile(file)).subarray(0, 4)).toEqual(Buffer.from([0x1a, 0x45, 0xdf, 0xa3]))
    await expect(pill.getByRole('meter')).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('a second recording starts under 1 s after stop and both ready states reach the pill', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData)
  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    await observe(pill)
    const button = pill.getByRole('button')
    await button.click()
    await audioStarted(pill)
    await pill.waitForTimeout(350)
    await button.click()
    await expect(pill.locator('[data-state="transcribing"]')).toHaveCount(1)
    await button.click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(1)
    await expect(pill.locator('[data-session-id]')).toHaveCount(2)
    const gap = await pill.evaluate(() => {
      const values = Reflect.get(window, 'observations') as { id: string; state: string; at: number }[]
      const first = values.find(item => item.state === 'recording')
      const second = values.find(item => item.state === 'recording' && item.id !== first?.id)
      const clicks = Reflect.get(window, 'clicks') as number[]
      if (!second || clicks[1] === undefined) throw new Error('Missing stop or second start')
      return second.at - clicks[1]
    })
    expect(gap).toBeLessThan(1000)
    await expect.poll(() => pill.evaluate(() => performance.getEntriesByType('mark').filter(entry => entry.name.startsWith('openyap:media-start:')).length)).toBe(2)
    await pill.waitForTimeout(350)
    await button.click()
    await expect.poll(() => pill.evaluate(() => {
      const values = Reflect.get(window, 'observations') as { id: string; state: string }[]
      return new Set(values.filter(item => item.state === 'ready').map(item => item.id)).size
    })).toBe(2)
    console.log(`Second recording gap: ${gap.toFixed(2)} ms; ready sessions observed: 2`)
  } finally {
    await cleanup(app, userData)
  }
})

test('pointer drag persists the pill position across a restart', async () => {
  const userData = await temporaryUserData()
  let app = await launch(userData)
  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    const before = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap Pill')?.getBounds())
    if (!before) throw new Error('Pill missing')
    const box = await pill.getByRole('button').boundingBox()
    if (!box) throw new Error('Pill button missing')
    await pill.mouse.move(box.x + box.width / 2, box.y + box.height / 2)
    await pill.mouse.down()
    await pill.mouse.move(box.x + box.width / 2 - 100, box.y + box.height / 2 - 80, { steps: 1 })
    await pill.mouse.up()
    await expect.poll(() => app.evaluate(({ BrowserWindow }) => {
      const bounds = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap Pill')?.getBounds()
      return bounds && { x: bounds.x, y: bounds.y }
    })).toEqual({ x: before.x - 100, y: before.y - 80 })
    const dragged = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap Pill')?.getBounds())
    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
    await app.close()
    expect(JSON.parse(await readFile(join(userData, 'settings.json'), 'utf8')).pillPosition).toEqual({ x: before.x - 100, y: before.y - 80 })
    app = await launch(userData)
    await windowByTitle(app, 'OpenYap Pill')
    expect(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap Pill')?.getBounds())).toEqual(dragged)
  } finally {
    await cleanup(app, userData)
  }
})

test('denied microphone permission cancels capture and displays the blocked state', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData, true, false)
  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    await observe(pill)
    await app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows().find(window => window.getTitle() === 'OpenYap Pill')?.webContents
      contents?.session.setPermissionCheckHandler(() => false)
      contents?.session.setPermissionRequestHandler((_sender, _permission, callback) => { callback(false) })
    })
    await pill.getByRole('button').click()
    await expect(pill.getByText('Microphone blocked', { exact: true })).toBeVisible()
    await expect.poll(() => pill.evaluate(() => {
      const values = Reflect.get(window, 'observations') as { state: string }[]
      return values.some(item => item.state === 'cancelled')
    })).toBe(true)
    await expect(pill.locator('[data-session-id]')).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('permission handlers allow only pill audio and deny camera and main-window audio', async () => {
  const userData = await temporaryUserData()
  const app = await launch(userData, true, false)
  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    const main = await windowByTitle(app, 'OpenYap')
    const camera = await pill.evaluate(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: true })
        stream.getTracks().forEach(track => { track.stop() })
        return 'granted'
      } catch (error) { return error instanceof DOMException ? error.name : 'unknown' }
    })
    expect(camera).toBe('NotAllowedError')
    const otherWindow = await main.evaluate(async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
        stream.getTracks().forEach(track => { track.stop() })
        return 'granted'
      } catch (error) { return error instanceof DOMException ? error.name : 'unknown' }
    })
    expect(otherWindow).toBe('NotAllowedError')
    await pill.getByRole('button').click()
    await audioStarted(pill)
    await pill.getByRole('button').click()
    await expect(pill.locator('[data-state="recording"]')).toHaveCount(0)
  } finally {
    await cleanup(app, userData)
  }
})

test('normal macOS capture requests the system microphone permission API', async () => {
  test.skip(process.platform !== 'darwin')
  const userData = await temporaryUserData()
  const app = await launch(userData, false, false)
  try {
    const pill = await windowByTitle(app, 'OpenYap Pill')
    await app.evaluate(({ systemPreferences }) => {
      Object.assign(globalThis, { microphoneRequests: [] })
      systemPreferences.askForMediaAccess = async mediaType => {
        const requests = Reflect.get(globalThis, 'microphoneRequests') as string[]
        requests.push(mediaType)
        return false
      }
    })
    await pill.getByRole('button').click()
    await expect(pill.getByText('Microphone blocked', { exact: true })).toBeVisible()
    expect(await app.evaluate(() => Reflect.get(globalThis, 'microphoneRequests'))).toEqual(['microphone'])
  } finally {
    await cleanup(app, userData)
  }
})
