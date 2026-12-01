import type { ReactNode } from 'react'
import { Card, CardAction, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

/** A card with a title on the left and a control on the right. */
export function Panel({
  title,
  note,
  action,
  children,
}: {
  title: string
  note?: string
  action?: ReactNode
  children: ReactNode
}) {
  return (
    <Card size="sm" role="region" aria-label={title}>
      <CardHeader className="items-center">
        <div className="flex min-h-7 min-w-0 flex-wrap items-center gap-x-2.5 gap-y-0.5">
          <CardTitle role="heading" aria-level={2}>
            {title}
          </CardTitle>
          {note && <span className="text-xs text-muted-foreground">{note}</span>}
        </div>
        {action && <CardAction className="row-span-1 self-center">{action}</CardAction>}
      </CardHeader>
      <CardContent className="flex flex-1 flex-col">{children}</CardContent>
    </Card>
  )
}
