import type { ReactNode } from 'react'
import { CardSparkline } from '@/analytics/components/CardSparkline'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function StatCard({
  title,
  values,
  children,
}: {
  title: string
  values?: (number | null)[]
  children: ReactNode
}) {
  return (
    <Card className="relative min-h-32">
      {values && <CardSparkline values={values} />}
      <CardHeader className="relative">
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent className="relative">{children}</CardContent>
    </Card>
  )
}
