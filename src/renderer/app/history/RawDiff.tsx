import { Fragment, useMemo } from 'react'
import { wordDiff } from './word-diff'

export function Removed({ children }: { children: string }) {
  return <del className="text-muted-foreground decoration-raw">{children}</del>
}

export function Added({ children }: { children: string }) {
  return <ins className="rounded-[3px] bg-raw/18 text-raw no-underline">{children}</ins>
}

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
              <Removed>{part.text}</Removed>
            ) : part.kind === 'added' ? (
              <Added>{part.text}</Added>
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
