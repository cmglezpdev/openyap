import { join } from 'node:path'
import { BrowserWindow, screen } from 'electron'
import type { Settings } from '@shared/settings'
import { env } from '@main/app/env'
import { background, showOverlay } from './background'
import {
  anchorFromBounds,
  pillBoundsFromAnchor,
  pillPosition,
  pillSize,
  sizeStep,
  notchBounds,
  notchWindowWidth,
} from './position'
import { windowErrors } from './errors'
import type { Notch, PillPlacement } from '@shared/pill'
import { notchAnimationMargin, sizeTransitionMs } from '@shared/pill'

// The size transition plus a little time to settle.
const shrinkDelayMs = sizeTransitionMs + 80

const anchors = new WeakMap<BrowserWindow, { x: number; y: number }>()

export function createPill(settings: Settings): BrowserWindow {
  const position =
    settings.pillPosition === 'notch'
      ? notchBounds({
          display: screen.getPrimaryDisplay().bounds,
          notch: null,
          width: notchWindowWidth(settings.notchLayout, false, null),
          contentHeight: 0,
        })
      : pillPosition(
          settings.pillPosition,
          screen.getAllDisplays().map((display) => display.workArea),
          screen.getPrimaryDisplay().workArea,
        )

  const pill = new BrowserWindow({
    ...pillSize,
    ...position,
    title: 'OpenYap Pill',
    // panel never activates the app and joins full-screen Spaces; focusable: false keeps the caret in the target app. A plain window needs skipTransformProcessType: false, which hides the Dock icon.
    type: 'panel',
    focusable: false,
    frame: false,
    // With rounded corners macOS keeps the window below the menu bar, so the notch island could not reach the top edge.
    roundedCorners: false,
    transparent: true,
    hasShadow: false,
    resizable: false,
    skipTaskbar: true,
    show: false,
    webPreferences: {
      preload: join(__dirname, '../preload/pill.js'),
      // Chromium shares zoom per origin. With the app window's session, zooming the app window would scale the pill past its fixed window and clip it.
      partition: 'pill',
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: !background,
    },
  })

  anchors.set(pill, position)
  if (settings.pillPosition === 'notch') pill.setIgnoreMouseEvents(true)

  pill.setAlwaysOnTop(true, 'screen-saver')

  pill.setVisibleOnAllWorkspaces(true, {
    visibleOnFullScreen: true,
    skipTransformProcessType: true,
  })

  pill.once('ready-to-show', () => {
    showOverlay(pill)
  })

  pill.webContents.on('will-navigate', (event) => {
    event.preventDefault()
  })

  pill.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))

  return pill
}

export function setPillHidden(pill: BrowserWindow, hidden: boolean): void {
  if (!background) pill.setIgnoreMouseEvents(hidden)
}

export function loadPill(pill: BrowserWindow): void {
  const devServer = env.ELECTRON_RENDERER_URL

  if (devServer) void pill.loadURL(`${devServer}/pill/index.html`)
  else void pill.loadFile(join(__dirname, '../renderer/pill/index.html'))
}

type Size = { width: number; height: number }

const placements = new WeakMap<BrowserWindow, { notch: Notch | null }>()

export function setPillPlacement(
  pill: BrowserWindow,
  placement: PillPlacement,
  notch: Notch | null,
): void {
  if (placement.kind === 'notch') placements.set(pill, { notch })
  else placements.delete(pill)
}

const shrinks = new WeakMap<BrowserWindow, { size: Size; timer: ReturnType<typeof setTimeout> }>()

function setPillSize(pill: BrowserWindow, size: Size): void {
  if (pill.isDestroyed()) return

  const placement = placements.get(pill)
  const display = screen.getPrimaryDisplay()

  const bounds = placement
    ? notchBounds({
        display: display.bounds,
        notch: placement.notch,
        width: size.width,
        contentHeight: size.height - notchAnimationMargin,
      })
    : pillBoundsFromAnchor(
        savedPillPosition(pill),
        size,
        screen.getAllDisplays().map((display) => display.workArea),
        display.workArea,
      )

  const current = pill.getBounds()

  if (
    current.x === bounds.x &&
    current.y === bounds.y &&
    current.width === bounds.width &&
    current.height === bounds.height
  )
    return

  pill.setBounds(bounds, false)
}

// Grows at once and shrinks after the size transition, so no frame of the animation is clipped.
export function resizePill(pill: BrowserWindow, wanted: Size): void {
  if (pill.isDestroyed()) return

  const pending = shrinks.get(pill)

  if (pending && pending.size.width === wanted.width && pending.size.height === wanted.height) {
    setPillSize(pill, pill.getBounds())

    return
  }

  if (pending) clearTimeout(pending.timer)

  shrinks.delete(pill)

  const { now, later } = sizeStep(pill.getBounds(), wanted)

  setPillSize(pill, now)
  if (!later) return

  shrinks.set(pill, {
    size: later,
    timer: setTimeout(() => {
      shrinks.delete(pill)
      setPillSize(pill, later)
    }, shrinkDelayMs),
  })
}

export function movePill(pill: BrowserWindow, position: Settings['pillPosition']): void {
  const areas = screen.getAllDisplays().map((display) => display.workArea)
  const primary = screen.getPrimaryDisplay().workArea
  const anchor = pillPosition(position, areas, primary)

  anchors.set(pill, anchor)
  pill.setBounds(pillBoundsFromAnchor(anchor, pill.getBounds(), areas, primary), false)
}

export function savedPillPosition(pill: BrowserWindow) {
  const anchor = anchors.get(pill)

  if (!anchor) throw windowErrors.pillPositionUnavailable()

  return { ...anchor }
}

export function pillDragOrigin(pill: BrowserWindow) {
  return anchorFromBounds(pill.getBounds())
}
