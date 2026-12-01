// Hidden pages stay mounted, so their popups would stay open over the next page. Escape closes
// the top popup, whatever its kind, so a nested one needs one Escape for each level.
export function closePopups(levels = 3): void {
  if (!levels || !document.querySelector('[data-base-ui-portal] [data-open]')) return

  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  requestAnimationFrame(() => closePopups(levels - 1))
}
