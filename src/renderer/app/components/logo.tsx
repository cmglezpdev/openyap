import { hasLogo, logoId } from '@/lib/logos'
import { logoPaths, nonzero } from '@/lib/logo-paths'
import { cn } from '@/lib/utils'

const paths: Record<string, string | string[]> = logoPaths

function initials(id: string): string {
  const [first = '?', second] = id.split(/[^A-Za-z0-9]+/).filter(Boolean)
  const text = second ? first.charAt(0) + second.charAt(0) : first.slice(0, 2)

  return text.charAt(0).toUpperCase() + text.slice(1).toLowerCase()
}

/** The mark of a lab or a provider, in the text colour. It draws initials when it has no mark. */
export function Logo({ id, className }: { id: string; className?: string }) {
  const key = logoId(id)

  return (
    <svg
      viewBox="0 0 24 24"
      fill="currentColor"
      fillRule={nonzero.includes(key) ? undefined : 'evenodd'}
      className={cn('size-4 shrink-0', className)}
      aria-hidden="true"
    >
      {hasLogo(key) ? (
        [paths[key] ?? []].flat().map((path) => <path key={path} d={path} />)
      ) : (
        <>
          <rect
            x="1.5"
            y="1.5"
            width="21"
            height="21"
            rx="6"
            fill="none"
            stroke="currentColor"
            strokeOpacity=".55"
            strokeWidth="1.5"
          />
          <text x="12" y="16" textAnchor="middle" fontSize="10.5" fontWeight="600">
            {initials(id)}
          </text>
        </>
      )}
    </svg>
  )
}
