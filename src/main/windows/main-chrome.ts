import type { BrowserWindowConstructorOptions } from 'electron'
import type { Theme } from '@shared/theme'

// Native chrome is drawn before the renderer, so it cannot read the theme tokens.
const backgrounds: Record<Theme, string> = {
  gradient: '#151515',
  graphite: '#171717',
  noise: '#090909',
}

export function mainWindowChrome(platform: NodeJS.Platform, theme: Theme) {
  return {
    titleBarStyle: 'hidden',
    backgroundColor: backgrounds[theme],
    ...(platform === 'darwin'
      ? { trafficLightPosition: { x: 23, y: 30 } }
      : { titleBarOverlay: { color: backgrounds[theme], symbolColor: '#ededed', height: 48 } }),
  } satisfies Pick<
    BrowserWindowConstructorOptions,
    'titleBarStyle' | 'backgroundColor' | 'trafficLightPosition' | 'titleBarOverlay'
  >
}
