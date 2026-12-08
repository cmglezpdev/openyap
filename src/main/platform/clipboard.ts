import { clipboard, ClipboardItem } from 'electron'

/** Electron's clipboard. Each item it reads is a copy, so it can be written back after a paste. */
export const systemClipboard = () => ({
  ...clipboard,
  async read() {
    return Promise.all(
      (await clipboard.read()).map(
        async (item) =>
          new ClipboardItem(
            Object.fromEntries(
              await Promise.all(item.types.map(async (type) => [type, await item.getType(type)])),
            ),
          ),
      ),
    )
  },
})
