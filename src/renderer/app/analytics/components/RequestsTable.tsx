import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Panel } from '@/analytics/components/Panel'
import { RequestDetail } from '@/analytics/components/RequestDetail'
import { money, number } from '@/analytics/format'
import type { UsageEntry } from '@shared/usage'

const columns = [
  'Date',
  'Kind',
  'Provider / model',
  'Text',
  'Cost, USD',
  'Audio, s',
  'Tokens in / out',
  'Elapsed, ms',
  'Words',
  'App / project',
  '',
]

export function RequestsTable({
  entries,
  limit,
  onShowMore,
}: {
  entries: UsageEntry[]
  limit: number
  onShowMore(): void
}) {
  const [openId, setOpenId] = useState<number | null>(null)
  const opened = openId === null ? undefined : entries.find((entry) => entry.id === openId)

  return (
    <Panel title="Requests">
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs" aria-label="Usage requests">
          <thead className="text-muted-foreground">
            <tr>
              {columns.map((label, index) => (
                <th key={index} className="p-2">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {entries.slice(0, limit).map((entry) => (
              <tr key={entry.id} data-usage-id={entry.id} className="border-t">
                <td className="p-2 whitespace-nowrap">
                  <time dateTime={entry.createdAt}>
                    {new Date(entry.createdAt).toLocaleString()}
                  </time>
                </td>
                <td className="p-2 capitalize">{entry.kind}</td>
                <td className="p-2">
                  {entry.provider}
                  <br />
                  {entry.model}
                </td>
                <td className="max-w-56 truncate p-2" title={entry.text}>
                  {entry.text}
                </td>
                <td className="p-2">{money(entry.costUsd)}</td>
                <td className="p-2">{number(entry.audioSeconds)}</td>
                <td className="p-2">
                  {number(entry.inputTokens)} / {number(entry.outputTokens)}
                </td>
                <td className="p-2">{number(entry.elapsedMs)}</td>
                <td className="p-2">{number(entry.words)}</td>
                <td className="p-2">
                  {entry.target?.appName ?? 'Not pasted'}
                  {entry.target?.project && (
                    <>
                      <br />
                      {entry.target.project}
                    </>
                  )}
                </td>
                <td className="p-2">
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`View request ${entry.id}`}
                    onClick={() => {
                      setOpenId(entry.id)
                    }}
                  >
                    Details
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!entries.length && (
        <p className="my-3 text-sm text-muted-foreground">
          No matching requests. Try another date range or reset the filters.
        </p>
      )}
      <p className="my-3 text-xs text-muted-foreground">
        Showing {Math.min(limit, entries.length)} of {entries.length} requests. App and project
        totals count each session once, using its latest transcription.
      </p>
      {limit < entries.length && (
        <Button variant="secondary" onClick={onShowMore}>
          Show more
        </Button>
      )}
      {opened && (
        <RequestDetail
          entry={opened}
          onClose={() => {
            setOpenId(null)
          }}
        />
      )}
    </Panel>
  )
}
