import { useEffect, useRef, useState } from 'react'
import { HardDrive, ListFilter, Search, Trash2, X } from 'lucide-react'
import { toast } from 'sonner'
import type { HistoryQuery } from '@shared/history'
import type { RequestOutput } from '@shared/app-ipc'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  InputGroup,
  InputGroupAddon,
  InputGroupButton,
  InputGroupInput,
} from '@/components/ui/input-group'
import { Skeleton } from '@/components/ui/skeleton'
import { Kbd } from '@/components/ui/kbd'
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { formatBytes } from './format'
import { historyAction } from './use-history'

type Props = {
  active: boolean
  query: HistoryQuery
  setQuery(query: HistoryQuery): void
  filters: RequestOutput<'listHistoryFilters'>
  storage: RequestOutput<'historyStorage'>
  total: number
  loaded: boolean
  allCount: number
  onClear(): Promise<boolean>
  refresh(): void
}

function Storage({ storage, loaded, refresh }: Pick<Props, 'storage' | 'loaded' | 'refresh'>) {
  const [step, setStep] = useState<'info' | 'confirm' | 'deleting'>('info')
  const [shownBytes, setShownBytes] = useState(storage.bytes)
  const shown = useRef(shownBytes)

  useEffect(() => {
    const from = shown.current
    const start = performance.now()
    let frame = 0

    function animate(now: number) {
      const t = matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 1
        : Math.min(1, (now - start) / 500)

      shown.current = from + (storage.bytes - from) * (1 - (1 - t) ** 3)
      setShownBytes(shown.current)
      if (t < 1) frame = requestAnimationFrame(animate)
    }

    frame = requestAnimationFrame(animate)

    return () => cancelAnimationFrame(frame)
  }, [storage.bytes])

  async function remove() {
    setStep('deleting')

    if (await historyAction(() => window.openyapApp.deleteHistoryAudio())) {
      refresh()
      toast('Audio deleted, texts kept')
    }

    setStep('info')
  }

  return (
    <Popover onOpenChange={() => setStep('info')}>
      <PopoverTrigger
        render={<Button variant="outline" aria-label="Audio storage" className="history-storage" />}
      >
        <HardDrive />
        {loaded ? (
          <span className="tabular-nums">{formatBytes(shownBytes)}</span>
        ) : (
          <Skeleton className="h-3 w-12" />
        )}
      </PopoverTrigger>
      <PopoverContent align="end" aria-label="Audio storage" className="history-storage-popover">
        <PopoverTitle className="flex justify-between">
          Audio files <span className="tabular-nums">{formatBytes(shownBytes)}</span>
        </PopoverTitle>
        <PopoverDescription>
          {storage.files
            ? `${storage.files} recordings. Without audio you cannot re-transcribe or reveal the file. Every text stays.`
            : 'No audio is kept. Your texts are still here.'}
        </PopoverDescription>
        {storage.files > 0 &&
          (step === 'info' ? (
            <Button variant="destructive" size="sm" onClick={() => setStep('confirm')}>
              <Trash2 />
              Delete audio, keep texts
            </Button>
          ) : (
            <>
              <p className="text-xs text-muted-foreground">
                Delete {formatBytes(storage.bytes)} of audio permanently? You cannot undo this.
              </p>
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={step === 'deleting'}
                  onClick={() => setStep('info')}
                >
                  Cancel
                </Button>
                <Button
                  variant="destructive"
                  size="sm"
                  disabled={step === 'deleting'}
                  onClick={() => {
                    void remove()
                  }}
                >
                  {step === 'deleting' ? 'Deleting audio' : 'Delete audio'}
                </Button>
              </div>
            </>
          ))}
      </PopoverContent>
    </Popover>
  )
}

export function HistoryToolbar({
  active,
  query,
  setQuery,
  filters,
  storage,
  total,
  loaded,
  allCount,
  onClear,
  refresh,
}: Props) {
  const input = useRef<HTMLInputElement>(null)
  const toolbar = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)
  const [clear, setClear] = useState(false)
  const [clearing, setClearing] = useState(false)
  const count = query.apps.length + query.projects.length
  const searching = Boolean(query.search || count)

  function change(value: Partial<HistoryQuery>) {
    setQuery({ ...query, ...value, limit: 50 })
  }

  function toggle(key: 'apps' | 'projects', value: string) {
    change({
      [key]: query[key].includes(value)
        ? query[key].filter((item) => item !== value)
        : [...query[key], value],
    })
  }

  useEffect(() => {
    if (!active) return

    function shortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        input.current?.focus()
        input.current?.select()
      }
    }

    window.addEventListener('keydown', shortcut)

    return () => window.removeEventListener('keydown', shortcut)
  }, [active])

  useEffect(() => {
    const scroll = toolbar.current?.closest('.shell-page')

    if (!scroll) return

    const update = () => setScrolled(scroll.scrollTop > 4)

    scroll.addEventListener('scroll', update, { passive: true })

    return () => scroll.removeEventListener('scroll', update)
  }, [])

  return (
    <div ref={toolbar} className="history-toolbar" data-scrolled={scrolled}>
      <div className="history-toolbar-row">
        <InputGroup className="history-search">
          <InputGroupAddon>
            <Search aria-hidden="true" />
          </InputGroupAddon>
          <InputGroupInput
            ref={input}
            aria-label="Search dictations"
            placeholder="Search dictations"
            value={query.search}
            autoComplete="off"
            spellCheck={false}
            onChange={(event) => change({ search: event.target.value })}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.stopPropagation()
                if (query.search) change({ search: '' })
                else input.current?.blur()
              }
            }}
          />
          <InputGroupAddon align="inline-end">
            {searching ? (
              <>
                <span role="status" className="history-result-count">
                  {total} results
                </span>
                {query.search && (
                  <InputGroupButton
                    size="icon-xs"
                    aria-label="Clear search"
                    onClick={() => {
                      change({ search: '' })
                      input.current?.focus()
                    }}
                  >
                    <X />
                  </InputGroupButton>
                )}
              </>
            ) : (
              <Kbd>{document.documentElement.dataset.platform === 'darwin' ? '⌘F' : 'Ctrl+F'}</Kbd>
            )}
          </InputGroupAddon>
        </InputGroup>
        <Popover>
          <PopoverTrigger render={<Button variant="outline" />}>
            <ListFilter />
            Filter{count > 0 && <Badge>{count}</Badge>}
          </PopoverTrigger>
          <PopoverContent align="end" aria-label="Filter dictations" className="history-filter">
            <PopoverTitle className="sr-only">Filter dictations</PopoverTitle>
            <fieldset>
              <legend>Apps</legend>
              {filters.apps.map((app) => (
                <label key={app.bundleId}>
                  <Checkbox
                    checked={query.apps.includes(app.bundleId)}
                    onCheckedChange={() => toggle('apps', app.bundleId)}
                  />
                  <span>{app.appName}</span>
                  <span className="history-filter-count">{app.count}</span>
                </label>
              ))}
              {!filters.apps.length && <p>No apps yet</p>}
            </fieldset>
            <fieldset>
              <legend>Projects</legend>
              {filters.projects.map((project) => (
                <label key={project.project}>
                  <Checkbox
                    checked={query.projects.includes(project.project)}
                    onCheckedChange={() => toggle('projects', project.project)}
                  />
                  <span>{project.project}</span>
                  <span className="history-filter-count">{project.count}</span>
                </label>
              ))}
              {!filters.projects.length && <p>No projects yet</p>}
            </fieldset>
            <p className="text-xs text-muted-foreground">
              Dictations without an app are hidden while you filter.
            </p>
          </PopoverContent>
        </Popover>
        <Storage storage={storage} loaded={loaded} refresh={refresh} />
        <AlertDialog open={clear} onOpenChange={setClear}>
          <Button
            variant="outline"
            className="history-clear"
            disabled={!allCount}
            onClick={() => setClear(true)}
          >
            <Trash2 />
            <span>Clear all</span>
          </Button>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Clear all history?</AlertDialogTitle>
              <AlertDialogDescription>
                This deletes the texts and audio of {allCount} dictations, including any hidden by
                search or filters, and {formatBytes(storage.bytes)} of audio. You cannot undo it.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel disabled={clearing}>Cancel</AlertDialogCancel>
              <AlertDialogAction
                variant="destructive"
                disabled={clearing}
                onClick={() => {
                  setClear(false)
                  setClearing(true)
                  void onClear().finally(() => setClearing(false))
                }}
              >
                Delete everything
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
      {count > 0 && (
        <div className="history-filter-badges">
          {query.apps.map((id) => (
            <Badge key={id} variant="secondary">
              {filters.apps.find((app) => app.bundleId === id)?.appName ?? id}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${filters.apps.find((app) => app.bundleId === id)?.appName ?? id} filter`}
                onClick={() => toggle('apps', id)}
              >
                <X />
              </Button>
            </Badge>
          ))}
          {query.projects.map((project) => (
            <Badge key={project} variant="secondary">
              {project}
              <Button
                variant="ghost"
                size="icon-sm"
                aria-label={`Remove ${project} filter`}
                onClick={() => toggle('projects', project)}
              >
                <X />
              </Button>
            </Badge>
          ))}
          <Button variant="ghost" size="sm" onClick={() => change({ apps: [], projects: [] })}>
            Clear filters
          </Button>
          <span>{total} dictations</span>
        </div>
      )}
    </div>
  )
}
