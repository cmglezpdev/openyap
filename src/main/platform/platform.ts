import type { DeliveryTarget } from '../../shared/delivery'

export type Platform = {
  // Puts text on the clipboard and pastes it. read is false when the target did not read it within the helper's cap.
  paste(text: string): Promise<{ target: DeliveryTarget; read: boolean }>
  // Resolves when a new clipboard write can no longer reach the previous paste's keystroke: the target read it, or the wait ran out.
  settle(): Promise<void>
  accessibility(): 'granted' | 'denied'
  requestAccessibility(): void
  dispose(): void
}
