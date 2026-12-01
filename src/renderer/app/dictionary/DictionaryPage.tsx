import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent } from 'react'
import { CornerDownLeftIcon, InfoIcon, PlusIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { requests } from '@shared/app-ipc'
import { usePage } from '@/components/page'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '@/components/ui/empty'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { CountUp } from '@/components/motion'
import { useFlip } from '@/lib/motion'
import { useSettings } from '@/settings-context'
import { BoardChip } from './BoardChip'
import { dictionaryQueue } from './save-queue'
import {
  addWords,
  fold,
  isList,
  plain,
  renameWord,
  sortWords,
  wordProblem,
  WORD_LIMIT,
} from './words'
import type { Order } from './words'

const preference = 'openyap.dictionary.order'

export function DictionaryPage() {
  const context = useSettings()

  if (!context.settings) return null

  return <DictionaryBoard initial={context.settings.dictionary} />
}

function DictionaryBoard({ initial }: { initial: string[] }) {
  const { settings, save } = useSettings()
  const { active, scroller } = usePage()

  const [queue] = useState(() =>
    dictionaryQueue({
      initial,
      save: async (dictionary) => {
        const parsed = requests.saveDictionary.input.safeParse({ dictionary })

        if (!parsed.success)
          return { ok: false, error: parsed.error.issues[0]?.message ?? 'Invalid word' }

        const reply = await save(
          () => window.openyapApp.saveDictionary(parsed.data),
          'Could not save dictionary',
        )

        return reply.ok ? { ok: true, words: reply.value.dictionary } : reply
      },
      onError: (error) => toast.error(error),
    }),
  )

  const words = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  const [query, setQuery] = useState('')
  const [error, setError] = useState('')

  const [order, setOrder] = useState<Order>(() =>
    localStorage.getItem(preference) === 'az' ? 'az' : 'new',
  )

  const focused = useRef('')
  const [selected, setSelected] = useState<string[]>([])
  const anchor = useRef('')
  const input = useRef<HTMLInputElement>(null)
  const root = useRef<HTMLDivElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const nodes = useRef(new Map<string, HTMLDivElement>())
  const text = query.trim()
  const needle = isList(text) ? '' : text
  const shown = sortWords(words, order, needle)
  const hits = words.filter((word) => plain(word).includes(plain(needle)))
  const noMatch = !!words.length && !!needle && !hits.length
  const duplicate = words.find((word) => fold(word) === fold(text))

  const hint =
    error ||
    (text && !isList(text) && wordProblem(text)) ||
    (duplicate ? `Already here as ${duplicate}` : '')

  const listRef = useFlip<HTMLDivElement>(JSON.stringify(shown))
  const selection = selected.filter((word) => words.includes(word))

  useEffect(() => {
    const container = scroller.current
    const element = root.current

    if (!container || !element || !active) return

    const resize = () => {
      element.style.height = `${Math.max(240, container.clientHeight - 28)}px`
    }

    const observer = new ResizeObserver(resize)

    observer.observe(container)
    resize()

    return () => observer.disconnect()
  }, [active, scroller])

  function focusWord(word: string | undefined) {
    if (!word) {
      input.current?.focus()

      return
    }

    focused.current = word

    const focus = () => {
      const node = nodes.current.get(word)

      node?.focus({ preventScroll: true })
      node?.scrollIntoView({ block: 'nearest' })
    }

    if (nodes.current.has(word)) focus()
    else requestAnimationFrame(focus)
  }

  function add(textToAdd = query) {
    const result = addWords(queue.getSnapshot(), textToAdd)

    if (!result.added.length) {
      setError(result.message)

      return
    }

    queue.change((latest) => addWords(latest, textToAdd).words)
    setQuery('')
    setError('')
    toast.success(result.message)
    board.current?.scrollTo({ top: 0 })
  }

  function remove(gone: string[]) {
    const previous = queue.getSnapshot()

    const positions = previous.flatMap((word, index) =>
      gone.includes(word) ? [{ word, index }] : [],
    )

    if (!positions.length) return

    queue.change((latest) => latest.filter((word) => !gone.includes(word)))
    setSelected([])

    toast(
      positions.length === 1
        ? `Deleted ${positions[0]?.word}`
        : `Deleted ${positions.length} words`,
      {
        icon: <Trash2Icon className="size-4" />,
        action: {
          label: 'Undo',
          onClick: () =>
            queue.change((latest) => {
              const next = [...latest]

              for (const { word, index } of positions)
                if (next.length < WORD_LIMIT && !next.some((item) => fold(item) === fold(word)))
                  next.splice(Math.min(index, next.length), 0, word)

              return next
            }),
        },
      },
    )
  }

  function rename(from: string, to: string, refocus: boolean) {
    const result = renameWord(queue.getSnapshot(), from, to)

    if (!result.ok) return result.error
    if (from !== result.word) {
      queue.change((latest) => {
        const renamed = renameWord(latest, from, to)

        return renamed.ok ? renamed.words : [...latest]
      })

      if (refocus) focusWord(result.word)
    }

    return ''
  }

  function toggle(word: string) {
    anchor.current = word

    setSelected((current) =>
      current.includes(word) ? current.filter((item) => item !== word) : [...current, word],
    )
  }

  function range(word: string) {
    const from = Math.max(0, shown.indexOf(anchor.current || word))
    const to = shown.indexOf(word)

    setSelected((current) => [
      ...new Set([...current, ...shown.slice(Math.min(from, to), Math.max(from, to) + 1)]),
    ])
  }

  function vertical(word: string, step: number) {
    const node = nodes.current.get(word)

    if (!node) return

    const box = node.getBoundingClientRect()
    let best: { word: string; score: number } | undefined

    for (const [other, element] of nodes.current) {
      const target = element.getBoundingClientRect()
      const distance = (target.top - box.top) * step

      if (distance < 4) continue

      const score = distance * 10000 + Math.abs(target.left - box.left)

      if (!best || score < best.score) best = { word: other, score }
    }

    return best?.word
  }

  async function copy(list: string[]) {
    try {
      await navigator.clipboard.writeText(list.join('\n'))
      toast.success(list.length === 1 ? `Copied ${list[0]}` : `Copied ${list.length} words`)
    } catch {
      toast.error('Could not copy words')
    }
  }

  function keydown(event: KeyboardEvent<HTMLDivElement>, word: string) {
    const index = shown.indexOf(word)
    let next: string | undefined

    if (event.key === 'ArrowRight') next = shown[index + 1]
    else if (event.key === 'ArrowLeft') next = shown[index - 1]
    else if (event.key === 'ArrowDown') next = vertical(word, 1)
    else if (event.key === 'ArrowUp') {
      next = vertical(word, -1)
      if (!next) input.current?.focus()
    } else if (event.key === 'Home') next = shown[0]
    else if (event.key === 'End') next = shown.at(-1)
    else if (event.key === ' ') toggle(word)
    else if (event.key === 'Escape') setSelected([])
    else if (event.key === 'Delete' || event.key === 'Backspace') {
      const gone = selection.length ? selection : [word]
      const remaining = shown.filter((item) => !gone.includes(item))

      remove(gone)
      focusWord(remaining[Math.min(index, remaining.length - 1)])
    } else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'a')
      setSelected(shown)
    else if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'c') {
      void copy(selection.length ? selection : [word])
    } else return

    event.preventDefault()
    event.stopPropagation()

    if (next) {
      focusWord(next)
      if (event.shiftKey) range(next)
    }
  }

  return (
    <div ref={root} className="-mb-2 flex min-h-0 flex-col gap-3">
      {!settings?.models.cleanup && (
        <Alert role="status">
          <InfoIcon />
          <AlertDescription>
            Words are fixed during cleanup. No cleanup model is selected.
          </AlertDescription>
          <AlertAction>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                location.hash = 'cleanup'
              }}
            >
              Choose model
            </Button>
          </AlertAction>
        </Alert>
      )}
      <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border bg-surface">
        <div className="z-2 shrink-0 border-b">
          <form
            onSubmit={(event) => {
              event.preventDefault()
              add()
            }}
          >
            <InputGroup variant="board">
              <InputGroupAddon>
                <PlusIcon />
              </InputGroupAddon>
              <InputGroupInput
                ref={input}
                variant="board"
                aria-label="Add or find a word"
                aria-describedby={hint ? 'dictionary-hint' : undefined}
                placeholder="Add a word, or paste a list"
                value={query}
                autoComplete="off"
                spellCheck={false}
                onChange={(event) => {
                  setQuery(event.target.value)
                  setError('')
                }}
                onKeyDown={(event) => {
                  if (event.nativeEvent.isComposing) return
                  if (event.key === 'Escape') {
                    event.stopPropagation()
                    setQuery('')
                    setError('')
                  }
                  if (event.key === 'ArrowDown') {
                    event.preventDefault()
                    focusWord(shown[0])
                  }
                }}
                onPaste={(event) => {
                  const pasted = event.clipboardData.getData('text')

                  if (isList(pasted)) {
                    event.preventDefault()
                    add(pasted)
                  }
                }}
              />
              {!!text && (
                <InputGroupAddon align="inline-end">
                  <span className="text-xs font-normal">
                    {isList(text) ? 'Add list' : duplicate ? 'Find' : 'Add'}
                  </span>
                  <CornerDownLeftIcon />
                </InputGroupAddon>
              )}
            </InputGroup>
          </form>
          {hint && (
            <p
              id="dictionary-hint"
              role={error ? 'alert' : 'status'}
              className={`pr-3.5 pb-3 pl-10.5 text-xs ${error || wordProblem(text) ? 'text-destructive' : 'text-muted-foreground'}`}
            >
              {hint}
            </p>
          )}
        </div>
        <div
          ref={board}
          data-testid="dictionary-board"
          className={`min-h-0 flex-1 overflow-auto px-4 pt-4.5 pb-6 ${words.length && !noMatch ? 'bg-[radial-gradient(circle,var(--dictionary-dot)_1px,transparent_1.3px)] bg-size-[20px_20px] bg-position-[-2px_-2px]' : ''}`}
          onClick={(event) => {
            if (event.target === event.currentTarget) setSelected([])
          }}
        >
          {!words.length ? (
            <EmptyDictionary onAdd={() => add('Claude Code')} />
          ) : noMatch ? (
            <Empty className="min-h-full">
              <EmptyHeader>
                <EmptyDescription>No words match “{needle}”</EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button variant="secondary" disabled={!!wordProblem(needle)} onClick={() => add()}>
                  <PlusIcon />
                  Add it
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <div
              ref={listRef}
              role="listbox"
              aria-label="Dictionary words"
              aria-multiselectable="true"
              className={`relative flex flex-wrap ${words.length <= 40 ? 'gap-3' : 'gap-2.5'}`}
            >
              {shown.map((word) => (
                <BoardChip
                  key={word}
                  word={word}
                  query={needle}
                  roomy={words.length <= 40}
                  selected={selection.includes(word)}
                  targets={selection.length > 1 && selection.includes(word) ? selection : [word]}
                  tabIndex={-1}
                  register={(node) => {
                    if (node) {
                      nodes.current.set(word, node)

                      node.tabIndex =
                        word === (shown.includes(focused.current) ? focused.current : shown[0])
                          ? 0
                          : -1
                    } else nodes.current.delete(word)
                  }}
                  onFocus={() => {
                    focused.current = word
                    for (const [other, node] of nodes.current)
                      node.tabIndex = other === word ? 0 : -1
                  }}
                  onClick={(event) => {
                    focusWord(word)
                    if (event.shiftKey) range(word)
                    else if (event.metaKey || event.ctrlKey || selection.length) toggle(word)
                    else anchor.current = word
                  }}
                  onKeyDown={(event) => keydown(event, word)}
                  onCopy={(list) => void copy(list)}
                  onDelete={remove}
                  onRemove={() => remove([word])}
                  onRename={(to, refocus) => rename(word, to, refocus)}
                />
              ))}
            </div>
          )}
        </div>
        {!!words.length && (
          <div className="flex h-11 shrink-0 items-center gap-2 border-t pr-2.5 pl-4">
            {selection.length ? (
              <>
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label="Clear selection"
                  onClick={() => setSelected([])}
                >
                  <XIcon />
                </Button>
                <span className="text-sm font-medium">{selection.length} selected</span>
                <Button variant="ghost" size="sm" onClick={() => setSelected(shown)}>
                  Select all
                </Button>
                <span className="flex-1" />
                <Button variant="outline" size="sm" onClick={() => void copy(selection)}>
                  Copy
                </Button>
                <Button variant="destructive" size="sm" onClick={() => remove(selection)}>
                  <Trash2Icon />
                  Delete
                </Button>
              </>
            ) : (
              <>
                <span role="status" className="text-xs text-muted-foreground">
                  <CountUp value={words.length} /> {words.length === 1 ? 'word' : 'words'}
                </span>
                <span className="flex-1" />
                {words.length >= 8 && (
                  <ToggleGroup
                    variant="segmented"
                    size="xs"
                    aria-label="Order"
                    value={[order]}
                    onValueChange={([value]) => {
                      if (value !== 'new' && value !== 'az') return

                      setOrder(value)
                      localStorage.setItem(preference, value)
                    }}
                  >
                    <ToggleGroupItem value="new">Newest</ToggleGroupItem>
                    <ToggleGroupItem value="az">A to Z</ToggleGroupItem>
                  </ToggleGroup>
                )}
              </>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

function EmptyDictionary({ onAdd }: { onAdd: () => void }) {
  return (
    <Empty className="min-h-full">
      <EmptyMedia className="w-full max-w-105">
        <div className="w-full overflow-hidden rounded-xl border bg-surface text-left shadow-lift">
          <div className="grid grid-cols-[64px_1fr] items-baseline bg-raw-surface px-4 py-3.25 text-sm leading-5.5 text-muted-foreground">
            <span className="text-xs text-raw">Heard</span>
            <p>
              open a <span className="rounded-sm bg-raw/22 px-1 py-px text-raw">cloud code</span>{' '}
              session in the repo
            </p>
          </div>
          <div className="grid grid-cols-[64px_1fr] items-baseline border-t px-4 py-3.25 text-sm leading-5.5">
            <span className="text-xs text-muted-foreground">Pasted</span>
            <p>
              Open a{' '}
              <span className="rounded-sm bg-foreground/16 px-1 py-px font-medium">
                Claude Code
              </span>{' '}
              session in the repo.
            </p>
          </div>
        </div>
      </EmptyMedia>
      <EmptyHeader className="max-w-105">
        <EmptyTitle>Teach OpenYap your words</EmptyTitle>
        <EmptyDescription>
          Names, products and places keep the exact spelling you give them.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button variant="secondary" onClick={onAdd}>
          <PlusIcon />
          Add Claude Code
        </Button>
      </EmptyContent>
    </Empty>
  )
}
