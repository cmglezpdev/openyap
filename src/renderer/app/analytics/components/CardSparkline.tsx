import { useId } from 'react'

type Point = { x: number; y: number }

export function CardSparkline({ values }: { values: (number | null)[] }) {
  const id = useId()

  if (!values.some((value) => value !== null)) return null

  const maximum = Math.max(...values.map((value) => value ?? 0), 1e-9)
  const segments: Point[][] = []
  let segment: Point[] = []

  values.forEach((value, index) => {
    if (value === null) {
      if (segment.length) segments.push(segment)

      segment = []

      return
    }

    segment.push({
      x: values.length === 1 ? 200 : (index / (values.length - 1)) * 400,
      y: 96 - (value / maximum) * 82,
    })
  })

  if (segment.length) segments.push(segment)

  return (
    <svg
      aria-hidden="true"
      data-sparkline
      className="pointer-events-none absolute inset-x-0 bottom-0 h-20 w-full text-foreground"
      viewBox="0 0 400 100"
      preserveAspectRatio="none"
    >
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity="0.1" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0.01" />
        </linearGradient>
      </defs>
      {segments.map((points, index) => {
        const first = points[0]
        const last = points.at(-1)

        if (!first || !last) return null

        const line = points.map((point, i) => `${i ? 'L' : 'M'} ${point.x} ${point.y}`).join(' ')

        return (
          <g key={index}>
            {points.length === 1 && (
              <circle cx={first.x} cy={first.y} r="2" fill="currentColor" fillOpacity="0.35" />
            )}
            <path d={`${line} L ${last.x} 100 L ${first.x} 100 Z`} fill={`url(#${id})`} />
            <path
              d={line}
              fill="none"
              stroke="currentColor"
              strokeOpacity="0.3"
              strokeWidth="1.5"
              vectorEffect="non-scaling-stroke"
            />
          </g>
        )
      })}
    </svg>
  )
}
