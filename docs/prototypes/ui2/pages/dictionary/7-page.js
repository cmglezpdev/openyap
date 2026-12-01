// Registers the three variants. The word count switch belongs to the prototype bar.
const D = UI2.dictionary

const variant = (id, name, note, build) => ({
  id,
  name,
  note,
  mount(el, ctx) {
    const unswitch = D.sizeSwitch()
    const unmount = build(el, ctx)

    return () => {
      unmount()
      unswitch()
    }
  },
})

UI2.definePage('dictionary', {
  variants: [
    variant(
      'A',
      'Board',
      'Words are chips on one board, and one field adds and finds. Playful and fast. 200 chips are harder to scan than rows.',
      D.wall,
    ),
    variant(
      'B',
      'Index',
      'An A to Z index in columns. Letters merge while words are few. Best at 200 words and for bulk delete. The plainest of the three.',
      D.index,
    ),
    variant(
      'C',
      'In context',
      'Each word shows the dictations it fixed, read from saved history. Only hiding a suggestion needs backend (one setting). No bulk delete.',
      D.context,
    ),
  ],
})
