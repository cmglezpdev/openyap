import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import type { UsageEntry } from '@shared/usage'
import { money, number } from '@/analytics/format'

export function RequestDetail({ entry, onClose }: { entry: UsageEntry; onClose(): void }) {
  const fields: [string, string][] = [
    ['ID', String(entry.id)],
    ['Session', entry.sessionId ?? 'None'],
    ['Kind', entry.kind === 'transcription' ? 'Transcription' : 'Cleanup'],
    ['Local date', new Date(entry.createdAt).toLocaleString()],
    ['UTC date', entry.createdAt],
    ['Provider', entry.provider],
    ['Model', entry.model],
    ['Recorded cost, USD', money(entry.costUsd)],
    ['Elapsed, ms', number(entry.elapsedMs)],
    ['Audio seconds', entry.kind === 'cleanup' ? 'Not applicable' : number(entry.audioSeconds)],
    ['Tokens in / out', `${number(entry.inputTokens)} / ${number(entry.outputTokens)}`],
    ['Words', number(entry.words)],
    ['App', entry.target?.appName ?? 'Not pasted'],
    ['Project', entry.target?.project ?? 'None'],
  ]

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
    >
      <DialogContent
        showCloseButton={false}
        className="max-h-[88vh] w-[min(40rem,calc(100%-2rem))] overflow-auto p-0 sm:max-w-2xl"
      >
        <div className="space-y-4 p-5">
          <DialogTitle id="request-detail-title" className="text-base font-medium">
            Request {entry.id}
          </DialogTitle>
          <dl className="grid grid-cols-2 gap-3 text-sm">
            {fields.map(([name, value]) => (
              <div key={name}>
                <dt className="text-xs text-muted-foreground">{name}</dt>
                <dd className="break-words">{value}</dd>
              </div>
            ))}
          </dl>
          <section className="space-y-1">
            <h3 className="text-xs text-muted-foreground">Text</h3>
            <pre
              data-testid="request-text"
              className="max-h-64 overflow-auto rounded-lg border p-3 text-sm leading-relaxed whitespace-pre-wrap"
            >
              {entry.text}
            </pre>
          </section>
          <div className="flex justify-end">
            <Button variant="secondary" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
