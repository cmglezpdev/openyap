export const searchWords = (text: string): string[] =>
  text.trim().toLowerCase().split(/\s+/).filter(Boolean)
