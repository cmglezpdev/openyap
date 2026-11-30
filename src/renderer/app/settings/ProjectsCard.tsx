import { useEffect, useState } from 'react'
import { requests } from '../../../shared/app-ipc'
import type { SettingsView } from '../../../shared/app-ipc'
import type { ProjectRule } from '../../../shared/project-rules'
import { Button } from '../components/ui/button'
import { Input } from '../components/ui/input'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/card'

export function ProjectsCard({ rules, onSaved }: { rules: ProjectRule[]; onSaved(settings: SettingsView): void }) {
  const [draft, setDraft] = useState(rules)
  const [apps, setApps] = useState<{ bundleId: string; appName: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    const load = (): void => {
      void window.openyapApp.listHistory({ limit: 1000 }).then(reply => {
        if (active && reply.ok) setApps([...new Map(reply.value.flatMap(row => row.target ? [[row.target.bundleId, row.target] as const] : [])).values()])
      }).catch(() => {})
    }
    load()
    const off = window.openyapApp.onHistoryChanged(load)
    return () => { active = false; off() }
  }, [])
  const dirty = JSON.stringify(draft) !== JSON.stringify(rules)
  async function save(): Promise<void> {
    const parsed = requests.saveProjectRules.input.safeParse({ projectRules: draft })
    setError('')
    setMessage('')
    if (!parsed.success) { setError(parsed.error.issues[0]?.message ?? 'Invalid project rule'); return }
    setBusy(true)
    try {
      const reply = await window.openyapApp.saveProjectRules(parsed.data)
      if (reply.ok) { setDraft(reply.value.projectRules); onSaved(reply.value); setMessage('Saved') } else setError(reply.error)
    } catch { setError('Could not save project rules') } finally { setBusy(false) }
  }
  return <Card aria-label="Projects" className="md:col-span-2">
    <CardHeader><CardTitle>Projects</CardTitle></CardHeader>
    <CardContent className="space-y-4">
      <p className="text-sm text-muted-foreground">Use {'{project}'} once to capture a project name and * for any text, for example * — {'{project}'} — Cursor.</p>
      <datalist id="project-apps">{apps.map(app => <option key={app.bundleId} value={app.bundleId}>{app.appName}</option>)}</datalist>
      {draft.map((rule, index) => <div key={index} role="group" aria-label={`Project rule ${index + 1}`} className="flex items-end gap-3">
        <label className="grid flex-1 gap-2 text-sm">Bundle ID<Input list="project-apps" value={rule.bundleId} disabled={busy} placeholder="com.todesktop.230313mzl4w4u92" onChange={event => { setDraft(draft.map((item, i) => i === index ? { ...item, bundleId: event.target.value } : item)) }} /></label>
        <label className="grid flex-1 gap-2 text-sm">Window title pattern<Input value={rule.pattern} disabled={busy} placeholder="* — {project} — Cursor" onChange={event => { setDraft(draft.map((item, i) => i === index ? { ...item, pattern: event.target.value } : item)) }} /></label>
        <Button variant="ghost" disabled={busy} aria-label={`Remove project rule ${index + 1}`} onClick={() => { setDraft(draft.filter((_, i) => i !== index)) }}>Remove</Button>
      </div>)}
      <div className="flex items-center gap-3">
        <Button variant="secondary" disabled={busy} onClick={() => { setDraft([...draft, { bundleId: '', pattern: '' }]); setMessage('') }}>Add rule</Button>
        <Button disabled={busy || !dirty} onClick={() => { void save() }}>{busy ? 'Saving…' : 'Save projects'}</Button>
        <span role="status" className="text-sm text-muted-foreground">{dirty ? 'Unsaved changes' : message}</span>
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    </CardContent>
  </Card>
}
