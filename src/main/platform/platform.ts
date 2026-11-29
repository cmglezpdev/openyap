import type { DeliveryTarget } from '../../shared/delivery'

export type Platform = {
  paste(): Promise<DeliveryTarget>
  accessibility(): 'granted' | 'denied'
  requestAccessibility(): void
  dispose(): void
}
