import type { Notch } from '@shared/pill'
import type { DeliveryTarget } from '@shared/delivery'
import type { HotkeyEvent, Hotkeys } from '@shared/hotkeys'

export type Platform = {
  // null when the helper did not answer: busy, failed or too old. An empty list means no screen has a notch.
  notches(): Promise<readonly Notch[] | null>
  // Puts text on the clipboard and pastes it. read is false when the target did not read it within the helper's cap.
  paste(text: string): Promise<{ target: DeliveryTarget; read: boolean }>
  // Resolves when a new clipboard write can no longer reach the previous paste's keystroke: the target read it, or the wait ran out.
  settle(): Promise<void>
  mediaPlaying(): Promise<boolean>
  media(action: 'pause' | 'play'): Promise<void>
  setHotkeys(hotkeys: Hotkeys | null): void
  onHotkey(listener: (event: HotkeyEvent) => void): () => void
  accessibility(): 'granted' | 'denied'
  requestAccessibility(): void
  dispose(): void
}
