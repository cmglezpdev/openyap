/** Every way the macOS helper and a paste fail. */
export const platformErrors = {
  /** The paste failed after the text was left on the clipboard. */
  pasteFailed: (reason: string) =>
    new Error(`${reason}. Text is on the clipboard. Paste it by hand.`),
  hotkeysRejected: (code: string, message: string) =>
    new Error(`Hotkeys rejected: ${code}: ${message}`),
  unexpectedReply: (id: number | null) => new Error(`Unexpected helper reply id ${id}`),
  replyMismatch: (id: number | null, command: string) =>
    new Error(`Reply ${id} does not match its ${command} request`),
  refused: (code: string, message: string) => new Error(`${code}: ${message}`),
  malformedReply: (reason: string) => new Error(`Malformed helper reply: ${reason}`),
  exited: (code: number | null, signal: string | null) =>
    new Error(`Helper exited with ${signal ? `signal ${signal}` : `code ${code}`}`),
  disposed: () => new Error('Helper disposed'),
}
