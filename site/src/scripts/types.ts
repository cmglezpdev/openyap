export type FilmRoot = HTMLElement & { onCursor?: ((x: number, y: number) => void) | null }
export type Target = string | Element | [number, number]
export type Beat = [number, string]
export type Range = '7d' | '30d' | 'all'
export type Metric = 'words' | 'minutes' | 'requests' | 'cost'
