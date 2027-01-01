import { clipboard, ClipboardItem } from 'electron'

/** Electron's clipboard. Each item it reads is a copy, so it can be written back after a paste. */
export const systemClipboard = () => ({
  ...clipboard,
  async read() {
    // An empty clipboard reads as one item with no types, which ClipboardItem rejects.
    const items = (await clipboard.read()).filter((item) => item.types.length)

    return Promise.all(
      items.map(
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
