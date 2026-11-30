import { Panel } from '@/analytics/components/Panel'
import type { targetBreakdown } from '@/analytics/domain/words'
import { number } from '@/analytics/format'

export function Breakdown({
  title,
  rows,
}: {
  title: string
  rows: ReturnType<typeof targetBreakdown>
}) {
  return (
    <Panel title={title}>
      <div className="max-h-64 overflow-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-muted-foreground">
            <tr>
              <th className="pb-2">{title === 'By app' ? 'App' : 'Project'}</th>
              <th>Words</th>
              <th>Dictations</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row, index) => (
              <tr key={index} className="border-t">
                <td className="py-2">{row.label}</td>
                <td>{number(row.words)}</td>
                <td>{number(row.dictations)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <p className="py-3 text-sm text-muted-foreground">No dictations in this selection.</p>
        )}
      </div>
    </Panel>
  )
}
