import type { Deliverer } from '../dictation/dictation'
import type { Platform } from './platform'

export const clipboardRestoreDelayMs = 80
export type Clipboard<Item> = {
  read(): Promise<Item[]>
  write(items: Item[]): Promise<void>
  writeText(text: string): Promise<void>
  readText(): Promise<string>
  clear(): void
}
export function createDeliverer<Item>({ platform, clipboard }: { platform: Pick<Platform, 'paste'>; clipboard: Clipboard<Item> }): Deliverer {
  return async ({ finalText }) => {
    const snapshot = await clipboard.read()
    let pasted
    try { pasted = await platform.paste(finalText) } catch (error) {
      await clipboard.writeText(finalText)
      throw new Error(`${error instanceof Error ? error.message : String(error)}. Text is on the clipboard. Paste it by hand.`)
    }
    // A target that has not read the dictation yet would paste the restored clipboard, so the dictation stays.
    if (!pasted.read) return pasted.target
    await new Promise(resolve => setTimeout(resolve, clipboardRestoreDelayMs))
    if (await clipboard.readText() === finalText) {
      if (snapshot.length) await clipboard.write(snapshot)
      else clipboard.clear()
    }
    return pasted.target
  }
}
