import type { FigurePart } from '@/analytics/format'
import { CountUp } from '@/components/motion'
import { cn } from '@/lib/utils'

/** A number that counts up, with a quiet unit. A dash when the value is unknown. */
export function Figure({
  value,
  parts,
}: {
  value: number | null
  parts: (value: number) => FigurePart[]
}) {
  if (value === null) return '–'

  return (
    <CountUp
      value={value}
      duration={600}
      className="normal-nums"
      format={(shown) =>
        parts(shown).map(({ text, role }, index) => (
          <span
            key={index}
            className={cn(
              role && 'text-muted-foreground',
              role === 'unit' && 'text-[max(0.56em,12px)] leading-none font-medium tracking-normal',
            )}
          >
            {/* The space keeps "15.7 min" as two words for a screen reader. */}
            {index > 0 && role !== 'rest' && ' '}
            {text}
          </span>
        ))
      }
    />
  )
}
