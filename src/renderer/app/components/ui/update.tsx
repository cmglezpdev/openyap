import type { ComponentProps } from 'react'
import { RotateCw } from 'lucide-react'
import { cn } from 'cn'
import { Button } from './button'

export function UpdateIconButton({
  spinning,
  dot,
  ...props
}: ComponentProps<typeof Button> & {
  spinning: boolean
  dot: 'error' | 'update' | null
}) {
  return (
    <Button
      {...props}
      variant="sidebar-ghost"
      size="icon-sm"
      className="relative"
    >
      <RotateCw
        aria-hidden="true"
        className={cn('size-3.75', spinning && 'motion-safe:animate-spin')}
      />
      {dot && (
        <span
          data-slot="update-dot"
          data-kind={dot}
          aria-hidden="true"
          className={cn(
            'absolute top-0.75 right-0.75 size-1.75 rounded-full ring-2 ring-background',
            dot === 'error' ? 'bg-destructive' : 'bg-update',
          )}
        />
      )}
    </Button>
  )
}

export function UpdateNotes({ notes }: { notes: { title: string; items: string[] }[] }) {
  return (
    <div
      aria-label="Release notes"
      tabIndex={0}
      className="flex max-h-37.5 flex-col gap-2 overflow-y-auto pr-0.5 text-sm [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]"
    >
      {notes.map((section, index) => (
        <section key={index}>
          <h4 className="mb-0.5 text-xs font-medium text-muted-foreground">{section.title}</h4>
          <ul className="list-disc pl-4">
            {section.items.map((item, index) => (
              <li className="not-first:mt-0.5" key={index}>
                {item}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}

export function UpdateStatus({ children }: ComponentProps<'p'>) {
  return (
    <p role="status" className="text-sm leading-normal text-muted-foreground">
      {children}
    </p>
  )
}

export function UpdateDownloadLabel({
  announcement,
  children,
}: ComponentProps<'div'> & { announcement: string | null }) {
  return (
    <div className="flex items-center justify-between text-sm text-muted-foreground tabular-nums">
      {children}
      <span role="status" className="sr-only">
        {announcement}
      </span>
    </div>
  )
}
