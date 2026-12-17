import type { Deliverer } from '@main/dictation/dictation'
import type { Platform } from './platform'
import { platformErrors } from './errors'
import { errorMessage } from '@shared/lib/error-message'

export const clipboardRestoreDelayMs = 80

export type Clipboard<Item> = {
  read(): Promise<Item[]>
  write(items: Item[]): Promise<void>
  writeText(text: string): Promise<void>
  readText(): Promise<string>
  clear(): void
}

export function createDeliverer<Item>({
  platform,
  clipboard,
}: {
  platform: Pick<Platform, 'paste' | 'settle'>
  clipboard: Clipboard<Item>
}): Deliverer {
  let pending: Promise<unknown> = Promise.resolve()
  // The clipboard from before a paste that no app read, kept while that dictation is still on the clipboard.
  let unread: { snapshot: Item[]; text: string } | undefined

  return (input) => {
    const next = pending.catch(() => {}).then(() => paste(input))

    pending = next

    return next
  }

  async function paste({ finalText }: Parameters<Deliverer>[0]) {
    // An unread dictation is served on demand, so reading the clipboard here would mark it read. Let its target take it first.
    await platform.settle()

    const current = await clipboard.read()

    const snapshot =
      unread && (await clipboard.readText()) === unread.text ? unread.snapshot : current

    unread = undefined

    let pasted

    try {
      pasted = await platform.paste(finalText)
    } catch (error) {
      await clipboard.writeText(finalText)
      // The dictation now sits on the clipboard unread, so the next paste restores what was there before it.
      unread = { snapshot, text: finalText }
      throw platformErrors.pasteFailed(errorMessage(error))
    }

    // A target that has not read the dictation yet would paste the restored clipboard, so the dictation stays. The next delivery settles first.
    if (!pasted.read) {
      unread = { snapshot, text: finalText }

      return pasted.target
    }

    await new Promise((resolve) => setTimeout(resolve, clipboardRestoreDelayMs))

    if ((await clipboard.readText()) === finalText) {
      if (snapshot.length) await clipboard.write(snapshot)
      else clipboard.clear()
    }

    return pasted.target
  }
}
