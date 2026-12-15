export type Finding = {
  file: string
  line: number
  severity: 'important' | 'pre_existing' | 'nit'
  summary: string
  failure_scenario: string
}

export type ReviewComment = { path: string; line: number; side: 'RIGHT'; body: string }

export function parseFindings(text: unknown): Finding[] | null
export function commentableLines(patch: string | undefined): Set<number>

export function buildReview(input: {
  findings: Finding[]
  files: { filename: string; patch?: string }[]
  posted: Set<string>
}): { body: string; comments: ReviewComment[] }
