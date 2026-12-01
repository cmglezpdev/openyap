const an = UI2.analytics

UI2.definePage('analytics', {
  variants: [
    {
      id: 'A',
      name: 'Overview, then detail',
      note: 'One scroll, simple first. The four numbers also pick the chart. Trade-off: the longest page.',
      mount: an.variantA,
    },
    {
      id: 'B',
      name: 'Two tabs',
      note: 'Overview shows your dictation, Usage shows models and money. Trade-off: words and cost are never on one screen.',
      mount: an.variantB,
    },
    {
      id: 'C',
      name: 'Bento',
      note: 'The year on top, then tiles that open in place. Trade-off: the table and the big charts are one click away.',
      mount: an.variantC,
    },
  ],
})
