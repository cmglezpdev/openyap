/** Every way the app finds that it cannot update itself. */
export const updateErrors = {
  translocated: () => new Error('Translocated bundle'),
  stalled: () => new Error('The update server stopped answering.'),
}
