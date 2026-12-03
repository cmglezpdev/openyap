import type { ComponentProps, ReactNode } from 'react'
import { cn } from 'cn'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function SetupLayout({
  rail,
  children,
  footer,
}: {
  rail?: ReactNode
  children: ReactNode
  footer: ReactNode
}) {
  return (
    <main className="flex h-full min-h-0 gap-6 px-6 pt-16 pb-6 [background:var(--window-texture),var(--window-background)]">
      <div className="window-drag" aria-hidden="true" />
      {rail && (
        <nav aria-label="Setup checklist" className="w-52 shrink-0 space-y-5 overflow-auto">
          {rail}
        </nav>
      )}
      <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border bg-card shadow-window">
        <div className="min-h-0 flex-1 overflow-auto p-5">{children}</div>
        <footer className="flex min-h-15 shrink-0 items-center justify-between gap-3 border-t px-6 py-3">
          {footer}
        </footer>
      </div>
    </main>
  )
}

export function SetupTitle({ className, ...props }: ComponentProps<'h1'>) {
  return <h1 className={cn('mb-2 text-2xl font-semibold tracking-tight', className)} {...props} />
}
export function SetupText({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-sm leading-relaxed text-muted-foreground', className)} {...props} />
}
export function SetupGroup({ className, ...props }: ComponentProps<'h2'>) {
  return (
    <h2 className={cn('mb-2 text-xs font-medium text-muted-foreground', className)} {...props} />
  )
}
export function SetupHero({
  children,
  compact = false,
  className,
}: {
  children: ReactNode
  compact?: boolean
  className?: string
}) {
  return (
    <div
      className={cn(
        'flex items-center justify-center rounded-xl border bg-surface text-center [&>svg]:text-muted-foreground',
        compact
          ? 'min-h-16 flex-row gap-3 p-3 [&>svg]:size-7'
          : 'min-h-36 flex-col gap-3 p-3 [&>svg]:size-10',
        className,
      )}
    >
      {children}
    </div>
  )
}

export function SetupExample({
  title,
  before,
  after,
  icon,
}: {
  title: string
  before?: string
  after: string
  icon: ReactNode
}) {
  return (
    <Card lifted className="w-full max-w-lg">
      <CardHeader>
        <CardTitle>
          <span className="flex items-center gap-2 text-left [&>svg]:size-4">
            {icon}
            {title}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-left">
        {before && (
          <p className="text-sm text-muted-foreground line-through decoration-muted-foreground/40">
            {before}
          </p>
        )}
        <p className="rounded-lg border border-input bg-input/20 px-3 py-2.5 text-sm leading-relaxed">
          {after}
        </p>
      </CardContent>
    </Card>
  )
}
