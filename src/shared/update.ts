import { z } from 'zod'

// The shape keeps a link built from a version on its GitHub release page.
export const releaseVersion = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/)

// Not strict: the feed is read by every installed version, so a field that a later release adds
// is dropped here instead of failing the whole changelog.
export const changeSectionSchema = z.object({ title: z.string(), items: z.array(z.string()) })

export const releaseNotesSchema = z.object({
  version: releaseVersion,
  /** The day from the release's CHANGELOG.md heading, such as 2026-12-17. */
  date: z.iso.date(),
  sections: z.array(changeSectionSchema),
})

/** The changelog field of latest-mac.yml: every release up to the newest, newest first. */
export const changelogSchema = z.array(releaseNotesSchema)

export const releaseSchema = z
  .object({
    /** The offered version. */
    version: z.string().min(1),
    /** Every release after the installed version, newest first, the offered one included. */
    changelog: changelogSchema,
  })
  .strict()

export type ChangeSection = z.infer<typeof changeSectionSchema>
export type ReleaseNotes = z.infer<typeof releaseNotesSchema>
export type Release = z.infer<typeof releaseSchema>

export const updateStateSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('unsupported'),
      reason: z.enum(['development', 'read-only-location']),
    })
    .strict(),
  z.object({ kind: z.literal('idle'), checkedAt: z.number().nullable() }).strict(),
  z.object({ kind: z.literal('checking') }).strict(),
  z.object({ kind: z.literal('available'), release: releaseSchema }).strict(),
  z
    .object({
      kind: z.literal('downloading'),
      release: releaseSchema,
      received: z.number().nonnegative(),
      total: z.number().nonnegative(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('waiting'),
      release: releaseSchema,
      stage: z.enum(['download', 'install']),
    })
    .strict(),
  z.object({ kind: z.literal('installing'), release: releaseSchema }).strict(),
  z.discriminatedUnion('retry', [
    z.object({ kind: z.literal('error'), message: z.string(), retry: z.literal('check') }).strict(),
    z
      .object({
        kind: z.literal('error'),
        message: z.string(),
        retry: z.literal('download'),
        release: releaseSchema,
      })
      .strict(),
  ]),
])

export type UpdateState = z.infer<typeof updateStateSchema>

export const changelogLimits = {
  /** The most releases the update popover lists. A link opens the older ones on GitHub. */
  releases: 5,
  /** The most changes it shows of one release. A link opens the rest on GitHub. */
  items: 5,
} as const

type Kind = { one: string; many: string }

const change: Kind = { one: 'change', many: 'changes' }

// The section titles of release-please-config.json. Any other title counts as a change.
const kinds = new Map<string, Kind>([
  ['Features', { one: 'feature', many: 'features' }],
  ['Bug Fixes', { one: 'fix', many: 'fixes' }],
  ['Performance Improvements', { one: 'improvement', many: 'improvements' }],
])

const kindOf = (title: string) => kinds.get(title) ?? change
const noun = (count: number, kind: Kind) => (count === 1 ? kind.one : kind.many)

export type ReleasePreview = {
  version: string
  date: string
  /** Its changes counted by kind, such as `1 fix, 4 improvements`. */
  summary: string
  /** The changes that show, in order. A section with none of them is left out. */
  sections: ChangeSection[]
  /** The changes left out, such as `11 more fixes`, or null when all of them show. */
  more: string | null
}

export type ChangelogPreview = {
  releases: ReleasePreview[]
  /** Such as `2 releases behind`, or null when one release separates the versions. */
  behind: string | null
  /** The releases left out, such as `And 2 older releases`, or null when all of them show. */
  older: string | null
}

function previewRelease({ version, date, sections }: ReleaseNotes): ReleasePreview {
  const total = sections.reduce((sum, section) => sum + section.items.length, 0)
  // A link to one more change would take the line that the change itself takes.
  const showing = total > changelogLimits.items + 1 ? changelogLimits.items : total
  let room = showing
  const shown: ChangeSection[] = []
  const counts = new Map<Kind, number>()
  const hidden = new Set<Kind>()

  for (const { title, items } of sections) {
    const kind = kindOf(title)
    const visible = items.slice(0, room)

    room -= visible.length

    if (items.length) counts.set(kind, (counts.get(kind) ?? 0) + items.length)
    if (visible.length) shown.push({ title, items: visible })
    if (visible.length < items.length) hidden.add(kind)
  }

  const left = total - showing
  const [only, ...others] = hidden
  const moreKind = only && others.length === 0 ? only : change

  return {
    version,
    date,
    summary: [...counts].map(([kind, count]) => `${count} ${noun(count, kind)}`).join(', '),
    sections: shown,
    more: left > 0 ? `${left} more ${noun(left, moreKind)}` : null,
  }
}

/** What the update popover shows of a changelog, within changelogLimits. */
export function previewChangelog(changelog: ReleaseNotes[]): ChangelogPreview {
  const older = changelog.length - changelogLimits.releases

  return {
    releases: changelog.slice(0, changelogLimits.releases).map(previewRelease),
    behind: changelog.length > 1 ? `${changelog.length} releases behind` : null,
    older: older > 0 ? `And ${older} older ${older === 1 ? 'release' : 'releases'}` : null,
  }
}
