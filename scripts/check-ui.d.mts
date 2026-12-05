export type Finding = { file: string; line: number; kind: string; snippet: string; text: string }
export type Allowance = { file: string; kind: string; snippet: string; why: string }
export function checkUi(sources: Record<string, string>, allow?: Allowance[]): Finding[]

export function readSources(
  files: string[],
  read?: (file: string) => string,
): Record<string, string>
