import type { DeliveryTarget } from '../../shared/delivery'

export type Platform = {
  // Puts text on the clipboard and pastes it. read is false when the target did not read it within the helper's cap.
  paste(text: string): Promise<{ target: DeliveryTarget; read: boolean }>
  accessibility(): 'granted' | 'denied'
  requestAccessibility(): void
  dispose(): void
}
