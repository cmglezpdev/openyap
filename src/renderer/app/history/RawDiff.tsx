import { Fragment, useMemo } from 'react'
import { wordDiff } from './word-diff'

export function RawDiff({ raw, clean }: { raw: string; clean: string }) {
  const diff = useMemo(() => wordDiff(raw, clean), [raw, clean])

  if (diff.kind === 'plain') return <>{diff.text}</>

  return (
    <>
      {diff.parts.map((part, index) => {
        const next = diff.parts[index + 1]
        const separate = next && !/\s$/u.test(part.text) && !/^\s/u.test(next.text)

        return (
          <Fragment key={index}>
            {part.kind === 'removed' ? (
              <del>{part.text}</del>
            ) : part.kind === 'added' ? (
              <ins>{part.text}</ins>
            ) : (
              <span>{part.text}</span>
            )}
            {separate ? ' ' : null}
          </Fragment>
        )
      })}
    </>
  )
}
