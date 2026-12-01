import { useEffect, useRef, useState, type PointerEvent } from 'react'
import {
  AppWindowIcon,
  CodeIcon,
  GlobeIcon,
  MousePointer2Icon,
  TerminalIcon,
  GripVerticalIcon,
  CheckIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { toast } from 'sonner'
import { matchProject, projectRule } from '@shared/project-rules'
import type { ProjectRule } from '@shared/project-rules'
import type { DictatedApp } from '@shared/history'
import { requests } from '@shared/app-ipc'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Item,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle,
} from '@/components/ui/item'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
} from '@/components/ui/command'
import {
  Saved,
  SettingsPanel,
  SettingsSection,
  PatternToken,
  PatternMark,
  PatternInsert,
  PatternInput,
  RuleGrip,
} from '@/components/ui/settings'
import { Collapse } from '@/components/motion'
import { useSettings } from '@/settings-context'
import { useFlip } from '@/lib/motion'
import { useSaved } from './use-saved'

type StoredRule = { id: string; rule: ProjectRule }
type RuleRow = { id: string; draft: ProjectRule }

function AppMark({ bundleId }: { bundleId: string }) {
  const Icon = /cursor/i.test(bundleId)
    ? MousePointer2Icon
    : /code/i.test(bundleId)
      ? CodeIcon
      : /chrome|safari|firefox|browser/i.test(bundleId)
        ? GlobeIcon
        : /terminal|ghostty|iterm/i.test(bundleId)
          ? TerminalIcon
          : AppWindowIcon

  return <Icon />
}

function Pattern({ value }: { value: string }) {
  return (
    <span className="inline-flex max-w-full items-center gap-1.25 overflow-hidden whitespace-pre">
      {value
        .split(/(\{project\}|\*)/)
        .filter(Boolean)
        .map((part, i) =>
          part === '*' || part === '{project}' ? (
            <PatternToken key={i} kind={part === '*' ? 'any' : 'project'}>
              {part === '*' ? 'any text' : 'project'}
            </PatternToken>
          ) : (
            <span key={i}>{part}</span>
          ),
        )}
    </span>
  )
}

function AppPicker({
  autoFocus,
  value,
  apps,
  onChange,
  refresh,
}: {
  autoFocus?: boolean
  value: string
  apps: DictatedApp[]
  onChange(value: string): void
  refresh(): void
}) {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const name = apps.find((app) => app.bundleId === value)?.appName ?? value
  const typed = query.trim()

  const pick = (value: string) => {
    onChange(value)
    setOpen(false)
    setQuery('')
  }

  return (
    <Popover
      open={open}
      onOpenChange={(value) => {
        setOpen(value)
        if (value) refresh()
      }}
    >
      <PopoverTrigger
        render={
          <Button variant="outline" className="w-full justify-between" autoFocus={autoFocus} />
        }
        aria-label={`App: ${name || 'none'}`}
      >
        <AppMark bundleId={value} />
        <span className="flex-1 truncate text-left">{name || 'Choose an app'}</span>
        <ChevronsUpDownIcon />
      </PopoverTrigger>
      <PopoverContent flush align="start" className="w-75">
        <Command>
          <CommandInput
            aria-label="App or bundle ID"
            placeholder="App or bundle ID"
            value={query}
            onValueChange={setQuery}
          />
          <CommandList>
            <CommandEmpty>Type a bundle ID, such as com.example.app</CommandEmpty>
            {apps.map((app) => (
              <CommandItem
                key={app.bundleId}
                value={`${app.appName} ${app.bundleId}`}
                checked={app.bundleId === value}
                onSelect={() => pick(app.bundleId)}
              >
                <AppMark bundleId={app.bundleId} />
                <span className="grid">
                  <span>{app.appName}</span>
                  <span className="text-xs text-muted-foreground">{app.bundleId}</span>
                </span>
              </CommandItem>
            ))}
            {typed && !apps.some((app) => app.bundleId === typed) && (
              <CommandItem value={`Use ${typed}`} onSelect={() => pick(typed)}>
                <PlusIcon />
                Use {typed}
              </CommandItem>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

function RuleSaved({ version }: { version: number }) {
  const { visible, ping } = useSaved()
  const last = useRef(version)

  useEffect(() => {
    if (last.current !== version) {
      last.current = version
      ping()
    }
  }, [version, ping])

  return <Saved visible={visible} />
}

function RuleEditor({
  row,
  apps,
  refresh,
  change,
  remove,
  done,
  busy,
}: {
  row: RuleRow
  apps: DictatedApp[]
  refresh(): void
  change(value: ProjectRule): void
  remove(): void
  done(): void
  busy: boolean
}) {
  const [trial, setTrial] = useState('')
  const [touched, setTouched] = useState(false)
  const patternRef = useRef<HTMLInputElement>(null)
  const parsed = projectRule.safeParse(row.draft)
  const problem = !parsed.success ? parsed.error.issues[0]?.message : null
  const capture = trial && parsed.success ? matchProject(row.draft.pattern, trial) : null

  function insert(text: string) {
    const input = patternRef.current

    if (!input) return

    const start = input.selectionStart ?? input.value.length
    const end = input.selectionEnd ?? start
    const pattern = input.value.slice(0, start) + text + input.value.slice(end)

    change({ ...row.draft, pattern })
    input.focus()
    requestAnimationFrame(() => input.setSelectionRange(start + text.length, start + text.length))
  }

  return (
    <SettingsPanel>
      <div className="grid grid-cols-1 items-start gap-3.5 @min-[600px]/page:grid-cols-[190px_minmax(0,1fr)]">
        <div className="grid gap-1.5">
          <Label>App</Label>
          <AppPicker
            autoFocus={!row.draft.bundleId}
            value={row.draft.bundleId}
            apps={apps}
            refresh={refresh}
            onChange={(bundleId) => {
              change({ ...row.draft, bundleId })
              if (!row.draft.pattern) patternRef.current?.focus()
            }}
          />
        </div>
        <div className="grid min-w-0 gap-1.5">
          <Label htmlFor={`pattern-${row.id}`}>Window title pattern</Label>
          <PatternInput
            ref={patternRef}
            id={`pattern-${row.id}`}
            value={row.draft.pattern}
            aria-invalid={touched && !!problem}
            placeholder="* — {project} — App name"
            onBlur={() => setTouched(true)}
            onChange={(event) => {
              setTouched(true)
              change({ ...row.draft, pattern: event.target.value })
            }}
            overlay={row.draft.pattern
              .split(/(\{project\}|\*)/)
              .filter(Boolean)
              .map((part, i) =>
                part === '*' || part === '{project}' ? (
                  <PatternMark key={i} project={part === '{project}'}>
                    {part}
                  </PatternMark>
                ) : (
                  part
                ),
              )}
            actions={
              <>
                {!row.draft.pattern.includes('{project}') && (
                  <PatternInsert
                    aria-label="Insert project"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => insert('{project}')}
                  >
                    {'{project}'}
                  </PatternInsert>
                )}
                <PatternInsert
                  aria-label="Insert any text"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => insert('*')}
                >
                  *
                </PatternInsert>
              </>
            }
          />
          {problem && touched && (
            <p role="alert" className="text-xs text-destructive">
              {problem}
            </p>
          )}
        </div>
        <div className="col-span-full grid gap-1.5">
          <div className="flex items-center justify-between gap-2">
            <Label htmlFor={`trial-${row.id}`}>Try a title</Label>
            <span role="status" className="flex items-center gap-1 text-xs text-muted-foreground">
              {trial &&
                (problem ? (
                  'Fix the pattern first'
                ) : capture ? (
                  <>
                    <CheckIcon className="size-3" />
                    Project <PatternToken kind="project">{capture}</PatternToken>
                  </>
                ) : (
                  'No match'
                ))}
            </span>
          </div>
          <Input
            id={`trial-${row.id}`}
            aria-label="Try a window title"
            placeholder="Paste a window title"
            value={trial}
            onChange={(event) => setTrial(event.target.value)}
          />
        </div>
      </div>
      <div className="mt-3.5 flex items-center justify-between">
        <Button variant="ghost" size="sm" onClick={remove} disabled={busy}>
          <Trash2Icon />
          Delete rule
        </Button>
        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            disabled={busy}
            onClick={() => {
              done()
            }}
          >
            Done
          </Button>
        </div>
      </div>
    </SettingsPanel>
  )
}

export function Projects({ rules }: { rules: ProjectRule[] }) {
  const settings = useSettings()
  const [initial] = useState(() => rules.map((rule) => ({ id: crypto.randomUUID(), rule })))
  const stored = useRef<StoredRule[]>(initial)

  const [rows, setRows] = useState<RuleRow[]>(() =>
    initial.map(({ id, rule }) => ({ id, draft: rule })),
  )

  const [open, setOpen] = useState<string | null>(null)
  const [apps, setApps] = useState<DictatedApp[]>([])
  const [versions, setVersions] = useState<Record<string, number>>({})
  const queue = useRef(Promise.resolve())
  const [pending, setPending] = useState(0)
  const displayed = [...Map.groupBy(rows, (row) => row.draft.bundleId).values()].flat()
  const list = useFlip<HTMLDivElement>(displayed.map((row) => row.id).join(','))

  function loadApps() {
    void window.openyapApp
      .listDictatedApps()
      .then((reply) => {
        if (reply.ok) setApps(reply.value)
      })
      .catch(() => {})
  }

  useEffect(loadApps, [])

  function commit(
    id: string,
    transform: (now: StoredRule[]) => StoredRule[],
    rollback: () => void,
    onSuccess?: () => void,
  ) {
    setPending((n) => n + 1)

    queue.current = queue.current
      .then(async () => {
        const next = transform(stored.current)

        const parsed = requests.saveProjectRules.input.safeParse({
          projectRules: next.map((item) => item.rule),
        })

        if (!parsed.success) {
          toast.error(parsed.error.issues[0]?.message ?? 'Invalid project rule')
          rollback()

          return
        }

        const reply = await settings.save(
          () => window.openyapApp.saveProjectRules(parsed.data),
          'Could not save project rules',
        )

        if (!reply.ok) {
          toast.error(reply.error)
          rollback()

          return
        }

        stored.current = next
        setVersions((now) => ({ ...now, [id]: (now[id] ?? 0) + 1 }))
        onSuccess?.()
      })
      .finally(() => setPending((n) => n - 1))
  }

  function change(id: string, draft: ProjectRule) {
    setRows((now) => now.map((row) => (row.id === id ? { ...row, draft } : row)))

    const parsed = projectRule.safeParse(draft)

    if (!parsed.success) return

    commit(
      id,
      (now) =>
        now.some((row) => row.id === id)
          ? now.map((row) => (row.id === id ? { id, rule: parsed.data } : row))
          : [...now, { id, rule: parsed.data }],
      () => {
        const previous = stored.current.find((row) => row.id === id)

        if (previous)
          setRows((now) =>
            now.map((row) =>
              row.id === id &&
              row.draft.bundleId === draft.bundleId &&
              row.draft.pattern === draft.pattern
                ? { ...row, draft: previous.rule }
                : row,
            ),
          )
      },
    )
  }

  function close() {
    if (pending) return

    setRows((now) =>
      now.flatMap((row) => {
        if (row.id !== open) return [row]

        const previous = stored.current.find((item) => item.id === row.id)

        return previous ? [{ id: row.id, draft: previous.rule }] : []
      }),
    )

    setOpen(null)
  }

  function add() {
    const id = crypto.randomUUID()

    setRows((now) => [
      ...now.filter((row) => row.id !== open || stored.current.some((item) => item.id === row.id)),
      { id, draft: { bundleId: '', pattern: '' } },
    ])

    setOpen(id)
  }

  function remove(id: string) {
    const index = stored.current.findIndex((row) => row.id === id)
    const previous = stored.current[index]

    setRows((now) => now.filter((row) => row.id !== id))
    setOpen(null)
    if (!previous) return

    commit(
      id,
      (now) => now.filter((row) => row.id !== id),
      () => {
        setRows((now) => {
          const next = [...now]

          next.splice(index, 0, { id, draft: previous.rule })

          return next
        })
      },
      () => {
        toast('Rule deleted', {
          action: {
            label: 'Undo',
            onClick: () => {
              commit(
                id,
                (now) => {
                  const next = [...now]

                  next.splice(Math.min(index, next.length), 0, previous)

                  return next
                },
                () => {},
                () => {
                  setRows((now) => {
                    const next = [...now]

                    next.splice(Math.min(index, next.length), 0, { id, draft: previous.rule })

                    return next
                  })
                },
              )
            },
          },
        })
      },
    )
  }

  function move(id: string, step: number) {
    const row = rows.find((row) => row.id === id)

    if (!row) return

    const own = rows.filter((item) => item.draft.bundleId === row.draft.bundleId)
    const from = own.findIndex((item) => item.id === id)
    const to = Math.max(0, Math.min(own.length - 1, from + step))

    if (to === from) return

    own.splice(from, 1)
    own.splice(to, 0, row)

    let index = 0

    const next = rows.map((item) =>
      item.draft.bundleId === row.draft.bundleId ? (own[index++] ?? item) : item,
    )

    setRows(next)

    commit(
      id,
      (now) =>
        next.flatMap((row) => {
          const item = now.find((item) => item.id === row.id)

          return item ? [item] : []
        }),
      () => setRows(rows),
    )
  }

  function drag(event: PointerEvent<HTMLButtonElement>, id: string) {
    if (event.button !== 0 || pending) return

    const item = list.current?.querySelector<HTMLElement>(`[data-key="${id}"]`)
    const row = rows.find((row) => row.id === id)

    if (!item || !row) return

    event.preventDefault()

    const handle = event.currentTarget

    handle.focus()
    handle.setPointerCapture(event.pointerId)

    const own = displayed.filter((other) => other.draft.bundleId === row.draft.bundleId)
    const from = own.findIndex((other) => other.id === id)

    const boxes = own.map((other) =>
      list.current?.querySelector<HTMLElement>(`[data-key="${other.id}"]`)?.getBoundingClientRect(),
    )

    const origin = event.clientY
    let to = from

    const update = (next: globalThis.PointerEvent) => {
      const delta = next.clientY - origin

      item.style.transform = `translateY(${delta}px)`
      item.style.zIndex = '1'

      let distance = Infinity

      boxes.forEach((box, index) => {
        if (!box) return

        const gap = Math.abs(next.clientY - (box.top + box.height / 2))

        if (gap < distance) {
          distance = gap
          to = index
        }
      })
    }

    const end = (next: globalThis.PointerEvent) => {
      handle.removeEventListener('pointermove', update)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
      item.style.transform = ''
      item.style.zIndex = ''
      if (next.type !== 'pointercancel') move(id, to - from)
    }

    handle.addEventListener('pointermove', update)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
  }

  return (
    <SettingsSection title="Projects">
      <ItemGroup ref={list} className="relative">
        {displayed.map((row, index) => {
          const name =
            apps.find((app) => app.bundleId === row.draft.bundleId)?.appName ?? row.draft.bundleId

          const expanded = open === row.id

          const multiple =
            rows.filter((item) => item.draft.bundleId === row.draft.bundleId).length > 1

          return (
            <div
              key={row.id}
              data-key={row.id}
              role="group"
              aria-label={`Project rule ${index + 1}`}
              className="relative not-first:border-t"
              onKeyDown={(e) => {
                if (e.key === 'Escape' && expanded && !e.defaultPrevented) {
                  e.stopPropagation()
                  close()
                  e.currentTarget.querySelector<HTMLButtonElement>('[aria-expanded]')?.focus()
                }
              }}
            >
              <div className="flex items-center">
                <Item
                  interactive
                  render={<button type="button" />}
                  aria-expanded={expanded}
                  onClick={() => {
                    if (pending) return
                    if (expanded) close()
                    else {
                      close()
                      setOpen(row.id)
                    }
                  }}
                >
                  <ItemMedia>
                    <AppMark bundleId={row.draft.bundleId} />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle>
                      {name || 'New rule'}
                      <RuleSaved version={versions[row.id] ?? 0} />
                    </ItemTitle>
                    <ItemDescription>
                      {row.draft.pattern ? (
                        <Pattern value={row.draft.pattern} />
                      ) : (
                        'Choose an app and write a pattern'
                      )}
                    </ItemDescription>
                  </ItemContent>
                  <ChevronDownIcon
                    className={`size-4 shrink-0 text-muted-foreground transition-transform duration-420 ease-spring ${expanded ? 'rotate-180' : ''}`}
                  />
                </Item>
                {multiple && (
                  <div className="mr-2">
                    <RuleGrip
                      aria-label={`Reorder rule ${index + 1}. Use Up and Down arrows`}
                      disabled={pending > 0}
                      onPointerDown={(event) => drag(event, row.id)}
                      onKeyDown={(event) => {
                        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                          event.preventDefault()
                          event.stopPropagation()
                          move(row.id, event.key === 'ArrowUp' ? -1 : 1)
                        }
                      }}
                    >
                      <GripVerticalIcon />
                    </RuleGrip>
                  </div>
                )}
              </div>
              <Collapse open={expanded}>
                <RuleEditor
                  row={row}
                  apps={apps}
                  refresh={loadApps}
                  change={(draft) => change(row.id, draft)}
                  remove={() => {
                    if (!pending) remove(row.id)
                  }}
                  done={close}
                  busy={pending > 0}
                />
              </Collapse>
            </div>
          )
        })}
        <Item interactive render={<button type="button" disabled={pending > 0} />} onClick={add}>
          <PlusIcon className="h-4 w-7" />
          Add rule
        </Item>
      </ItemGroup>
      <div className="mt-2 grid gap-1 text-xs leading-4.5 text-muted-foreground">
        <p>Use {'{project}'} once to capture a project name and * for any text.</p>
        <p>VS Code, Cursor and Terminal report their project without a rule.</p>
        {rows.some(
          (row) => rows.filter((item) => item.draft.bundleId === row.draft.bundleId).length > 1,
        ) && <p>Rules for the same app are tried from top to bottom. The first match wins.</p>}
      </div>
    </SettingsSection>
  )
}
