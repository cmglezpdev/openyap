// Registers the pages stt, cleanup and keys with their three variants.
const { store } = UI2
const MD = UI2.md

// Gives a block the height that is left in the window, so it scrolls inside. The CSS uses --fill only when there is room for panes.
MD.fill = (node, ctx, life, min) => {
  const measure = () => {
    if (!node.isConnected) return

    // Offsets, not rectangles: the dialog and the page scale while they open. An open picker does not count.
    let top = 0

    for (let at = node; at && at !== ctx.scroller; at = at.offsetParent) {
      top += at.offsetTop

      if (at.offsetParent && !ctx.scroller.contains(at.offsetParent)) {
        top -= ctx.scroller.offsetTop
        break
      }
    }

    top -= node.parentElement.querySelector('.md-picker')?.offsetHeight || 0

    node.style.setProperty(
      '--fill',
      `${Math.max(min, Math.round(ctx.scroller.clientHeight - top - 16))}px`,
    )
  }

  const observer = new ResizeObserver(measure)

  observer.observe(ctx.scroller)
  requestAnimationFrame(measure)
  life.add(() => observer.disconnect())
}

const notes = {
  A: [
    'List first',
    'The model in use on top, then one table of every model. Calmest to read. The prompt and its test are one tab away.',
  ],
  B: [
    'Workbench',
    'The model is a bar whose list opens in place, and the page is for trying. Fastest to iterate. The cleanup list starts closed.',
  ],
  C: [
    'Master-detail',
    'List left, the open model right, tested before you use it. Best to compare. A narrow window shows one side at a time.',
  ],
}

for (const page of ['stt', 'cleanup', 'keys'])
  UI2.definePage(page, {
    variants: ['A', 'B', 'C'].map((id) => ({
      id,
      name: notes[id][0],
      note: notes[id][1],
      mount(el, ctx) {
        const life = MD.life()

        el.classList.add('md-root')
        el.dataset.variant = id
        MD.stateSwitch(life)
        MD[id][page](el, ctx, life)

        return life.end
      },
    })),
  })
