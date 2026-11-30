import { z } from 'zod'

export const projectRule = z
  .object({
    bundleId: z.string().trim().min(1, 'Enter a bundle ID'),
    pattern: z
      .string()
      .refine((value) => value.split('{project}').length === 2, 'Include {project} exactly once'),
  })
  .strict()

export type ProjectRule = z.infer<typeof projectRule>

// A window title can come from a web page, so a match must never backtrack. `*` takes as much as it can and {project} as little as it can.
export function matchProject(pattern: string, title: string): string | null {
  const tokens = pattern.split(/(\{project\}|\*)/).filter(Boolean)
  // fits[i][at] is 1 when tokens from i on match the title from that position to its end.
  const fits: Uint8Array[] = []
  const fitsAt = (index: number, at: number): boolean => fits[index]?.[at] === 1
  const end = new Uint8Array(title.length + 2)

  end[title.length] = 1
  fits[tokens.length] = end

  for (let index = tokens.length - 1; index >= 0; index--) {
    const token = tokens[index] ?? ''
    const row = new Uint8Array(title.length + 2)

    fits[index] = row

    for (let at = title.length; at >= 0; at--) {
      const matches =
        token === '*'
          ? fitsAt(index + 1, at) || fitsAt(index, at + 1)
          : token === '{project}'
            ? at < title.length && (fitsAt(index + 1, at + 1) || fitsAt(index, at + 1))
            : fitsAt(index + 1, at + token.length) && title.startsWith(token, at)

      if (matches) row[at] = 1
    }
  }

  if (!fitsAt(0, 0)) return null

  let at = 0

  for (const [index, token] of tokens.entries()) {
    let next = at + token.length

    if (token === '*') for (next = title.length; !fitsAt(index + 1, next);) next--
    if (token === '{project}') {
      for (next = at + 1; !fitsAt(index + 1, next);) next++

      return title.slice(at, next)
    }

    at = next
  }

  return null
}
