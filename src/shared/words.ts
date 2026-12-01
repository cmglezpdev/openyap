const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' })

export function countWords(text: string): number {
  return Array.from(segmenter.segment(text)).filter((part) => part.isWordLike).length
}
