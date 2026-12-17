export type ChangelogEntry = {
  version: string
  date: string
  sections: { title: string; items: string[] }[]
}

export function releaseNotes(text: string, version: string): string
export function changelog(text: string, version: string): ChangelogEntry[]
export function changelogLine(text: string, version: string): string
