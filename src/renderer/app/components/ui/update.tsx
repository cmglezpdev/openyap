import type { ComponentProps, ReactNode } from 'react'
import { ArrowUpRight, ChevronRight, RotateCw } from 'lucide-react'
import { cn } from 'cn'
import type { ChangeSection } from '@shared/update'
import { Button } from './button'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from './collapsible'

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

export function UpdateNotes({ children }: { children: ReactNode }) {
  return (
    <div
      aria-label="Release notes"
      tabIndex={0}
      className="flex max-h-55 flex-col gap-2 overflow-y-auto pr-0.5 text-sm [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]"
    >
      {children}
    </div>
  )
}

export function UpdateSections({ sections }: { sections: ChangeSection[] }) {
  return sections.map((section, index) => (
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
  ))
}

/** The releases, one collapsible row each. */
export function UpdateReleases({ children }: { children: ReactNode }) {
  return <div className="flex flex-col">{children}</div>
}

export function UpdateRelease({
  version,
  summary,
  date,
  defaultOpen,
  children,
}: {
  version: string
  summary: string
  date: string
  defaultOpen: boolean
  children: ReactNode
}) {
  return (
    <Collapsible defaultOpen={defaultOpen} className="not-last:border-b">
      <CollapsibleTrigger className="group/release flex w-full items-baseline gap-2 rounded-md px-1 py-1.5 text-left outline-none transition-colors hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
        <ChevronRight
          aria-hidden="true"
          className="size-3.5 shrink-0 self-center text-muted-foreground transition-transform group-aria-expanded/release:rotate-90"
        />
        <span className="font-semibold tabular-nums">{version}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] text-muted-foreground">{summary}</span>
        <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{date}</span>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="flex flex-col gap-2 pb-2 pl-6.5">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}

/** Opens a page in the browser, such as the release on GitHub. */
export function UpdateLink({ children, onClick }: { children: ReactNode; onClick(): void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex w-fit items-center gap-1 rounded-sm text-[13px] text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      {children}
      <ArrowUpRight aria-hidden="true" className="size-3" />
    </button>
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
