import {
  DndContext,
  DragOverlay,
  PointerSensor,
  pointerWithin,
  closestCenter,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import type { CollisionDetection, Modifier } from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { dictionaryWords, generalSectionId } from '@shared/dictionary'
import type { DictionarySection } from '@shared/dictionary'
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { SearchIcon, InfoIcon, PlusIcon, FolderInputIcon, Trash2Icon, XIcon } from 'lucide-react'
import { toast } from 'sonner'
import { requests } from '@shared/app-ipc'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { WordTag } from '@/components/ui/word-tag'
import { SelectionBox } from '@/components/ui/selection-box'
import { Kbd } from '@/components/ui/kbd'
import { SectionAddWord } from './SectionAddWord'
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
import { useSettings } from '@/settings/settings-context'
import { SectionNameEditor } from './SectionHeader'
import { SortableSection, sectionSortableId } from './SortableSection'
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogCancel,
  AlertDialogAction,
} from '@/components/ui/alert-dialog'
import { BoardChip } from './BoardChip'
import { dictionaryQueue } from './save-queue'
import {
  addWords,
  moveSection,
  moveSectionToGeneral,
  moveWords,
  renameWord,
  sortSections,
  wordProblem,
  removeWords,
  restoreSection,
  restoreWords,
  undoMove,
  undoSectionMove,
} from './words'
import type { Order } from './words'
import { boxSelection, intersects, rectangle } from './box-select'
import type { BoxMode, Rectangle } from './box-select'

const preference = 'openyap.dictionary.order'
const foldedPreference = 'openyap.dictionary.folded'
type SectionDeletion = 'delete-words' | 'move-to-general'

type Dragging =
  { type: 'word'; word: string; targets: string[] } | { type: 'section'; sectionId: string }

const dictionaryCollision: CollisionDetection = (args) => {
  const sectionDrag = args.active.data.current?.type === 'section'

  const droppableContainers = args.droppableContainers.filter(
    (container) => container.data.current?.type === (sectionDrag ? 'section' : 'word-target'),
  )

  if (!sectionDrag) return pointerWithin({ ...args, droppableContainers })

  // A tall section's center barely moves while its header is dragged, so the
  // pointer picks the target. Keyboard drags have no pointer.
  const pointer = args.pointerCoordinates

  if (!pointer) return closestCenter({ ...args, droppableContainers })

  const within = pointerWithin({ ...args, droppableContainers })

  if (within.length) return within

  const { x, y } = pointer
  const collisionRect = { top: y, bottom: y, left: x, right: x, width: 0, height: 0 }

  return closestCenter({ ...args, droppableContainers, collisionRect })
}

// A dragged section moves only up and down, inside the board.
const sectionsOnVerticalAxis: Modifier = ({ active, transform }) =>
  active?.data.current?.type === 'section' ? { ...transform, x: 0 } : transform

export function DictionaryPage() {
  const context = useSettings()

  if (!context.settings) return null

  return <DictionaryBoard initial={context.settings.dictionary} />
}

function DictionaryBoard({ initial }: { initial: DictionarySection[] }) {
  const { settings, save } = useSettings()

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

  const sections = useSyncExternalStore(queue.subscribe, queue.getSnapshot)
  const words = dictionaryWords(sections)
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))
  const [dragging, setDragging] = useState<Dragging | null>(null)
  const [creating, setCreating] = useState(false)
  const [deleting, setDeleting] = useState<DictionarySection | null>(null)
  const [query, setQuery] = useState('')

  const [order, setOrder] = useState<Order>(() => {
    try {
      return localStorage.getItem(preference) === 'az' ? 'az' : 'new'
    } catch {
      return 'new'
    }
  })

  const [folded, setFolded] = useState<string[]>(() => {
    try {
      const stored: unknown = JSON.parse(localStorage.getItem(foldedPreference) ?? '[]')

      return Array.isArray(stored) && stored.every((id): id is string => typeof id === 'string')
        ? stored
        : []
    } catch {
      return []
    }
  })

  const focused = useRef('')
  const [selected, setSelected] = useState<string[]>([])
  const anchor = useRef('')
  const input = useRef<HTMLInputElement>(null)
  const board = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<Rectangle | null>(null)
  const finishBox = useRef<(() => void) | null>(null)
  const suppressClick = useRef(false)
  const nodes = useRef(new Map<string, HTMLDivElement>())
  const needle = query.trim()
  const shownSections = sortSections(sections, order, needle)
  const isFolded = (id: string) => !needle && folded.includes(id)
  const shown = dictionaryWords(shownSections.filter((section) => !isFolded(section.id)))
  const noMatch = !!needle && !shownSections.length
  const selection = selected.filter((word) => shown.includes(word))
  const selectable = useRef(shown)

  useLayoutEffect(() => {
    selectable.current = shown
  })

  useEffect(() => () => finishBox.current?.(), [])

  function startBox(event: PointerEvent<HTMLDivElement>) {
    suppressClick.current = false

    if (
      event.button !== 0 ||
      !event.isPrimary ||
      !(event.target instanceof Element) ||
      event.target.closest(
        '[data-slot="word-tag"], [data-section-header], button, input, textarea, a, [role="menu"], [contenteditable]',
      )
    )
      return

    const scroller = event.currentTarget
    const pointerId = event.pointerId
    const initial = [...selected]

    const mode: BoxMode =
      event.metaKey || event.ctrlKey ? 'toggle' : event.shiftKey ? 'add' : 'replace'

    const origin = { x: event.clientX, y: event.clientY }
    let pointer = origin
    let active = false
    let result = initial
    let frame = 0
    let previousTime = 0
    const listeners = new AbortController()

    const point = () => {
      const bounds = scroller.getBoundingClientRect()

      return {
        x:
          Math.max(bounds.left, Math.min(pointer.x, bounds.right)) -
          bounds.left +
          scroller.scrollLeft,
        y:
          Math.max(bounds.top, Math.min(pointer.y, bounds.bottom)) -
          bounds.top +
          scroller.scrollTop,
      }
    }

    const start = point()

    function update() {
      if (!active) return

      const nextBox = rectangle(start, point())
      const bounds = scroller.getBoundingClientRect()

      const touched = selectable.current.filter((word) => {
        const node = nodes.current.get(word)

        if (!node) return false

        const chip = node.getBoundingClientRect()

        return intersects(nextBox, {
          left: chip.left - bounds.left + scroller.scrollLeft,
          right: chip.right - bounds.left + scroller.scrollLeft,
          top: chip.top - bounds.top + scroller.scrollTop,
          bottom: chip.bottom - bounds.top + scroller.scrollTop,
        })
      })

      const next = boxSelection(initial, touched, mode)

      if (next.length !== result.length || next.some((word, index) => word !== result[index])) {
        result = next
        setSelected(next)
      }

      setBox((current) =>
        current &&
        current.left === nextBox.left &&
        current.top === nextBox.top &&
        current.right === nextBox.right &&
        current.bottom === nextBox.bottom
          ? current
          : nextBox,
      )
    }

    function scroll(time: number) {
      const bounds = scroller.getBoundingClientRect()
      const edge = 32

      const direction =
        pointer.y < bounds.top + edge
          ? -Math.min(1, (bounds.top + edge - pointer.y) / edge)
          : pointer.y > bounds.bottom - edge
            ? Math.min(1, (pointer.y - bounds.bottom + edge) / edge)
            : 0

      if (previousTime && pointer.x >= bounds.left && pointer.x <= bounds.right)
        scroller.scrollTop += direction * Math.min(time - previousTime, 32) * 0.6

      previousTime = time
      update()
      frame = requestAnimationFrame(scroll)
    }

    function finish(cancel = false) {
      listeners.abort()
      cancelAnimationFrame(frame)
      finishBox.current = null
      if (scroller.hasPointerCapture(pointerId)) scroller.releasePointerCapture(pointerId)

      setBox(null)
      suppressClick.current = active

      if (cancel) setSelected(initial)
      else if (!active) setSelected([])

      if (!active) return

      // Edge scrolling can carry the first selected chip out of view, so focus
      // the first one still visible. preventScroll keeps the scroll position.
      const kept = selectable.current.filter((item) => (cancel ? initial : result).includes(item))
      const view = scroller.getBoundingClientRect()

      const visible = kept.find((item) => {
        const chip = nodes.current.get(item)?.getBoundingClientRect()

        return chip && chip.top >= view.top && chip.bottom <= view.bottom
      })

      if (kept[0]) anchor.current = visible ?? kept[0]
      if (visible) nodes.current.get(visible)?.focus({ preventScroll: true })
    }

    finishBox.current = () => finish(true)
    event.preventDefault()

    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()

    scroller.setPointerCapture(pointerId)

    const options = { signal: listeners.signal }

    scroller.addEventListener(
      'pointermove',
      (move) => {
        if (!(move instanceof globalThis.PointerEvent)) return
        if (move.pointerId !== pointerId) return

        pointer = { x: move.clientX, y: move.clientY }

        if (!active && Math.hypot(pointer.x - origin.x, pointer.y - origin.y) >= 4) {
          active = true
          frame = requestAnimationFrame(scroll)
        }

        update()
      },
      options,
    )

    scroller.addEventListener(
      'pointerup',
      (up) => {
        if (!(up instanceof globalThis.PointerEvent)) return
        if (up.pointerId === pointerId) finish()
      },
      options,
    )

    scroller.addEventListener('pointercancel', () => finish(true), options)
    scroller.addEventListener('lostpointercapture', () => finish(true), options)
    scroller.addEventListener('scroll', update, options)
    window.addEventListener('blur', () => finish(true), options)

    window.addEventListener(
      'keydown',
      (key) => {
        if (key.key !== 'Escape') return

        key.preventDefault()
        key.stopImmediatePropagation()
        finish(true)
      },
      { ...options, capture: true },
    )
  }

  useEffect(() => {
    function find(event: globalThis.KeyboardEvent) {
      if (input.current?.closest('[hidden]')) return
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'f') {
        event.preventDefault()
        input.current?.focus()
      }
    }

    window.addEventListener('keydown', find)

    return () => window.removeEventListener('keydown', find)
  }, [])

  function setOpen(id: string, open: boolean) {
    const next = open ? folded.filter((item) => item !== id) : [...folded, id]

    setFolded(next)

    try {
      localStorage.setItem(foldedPreference, JSON.stringify(next))
    } catch {
      // Keep folding usable when browser storage is unavailable.
    }
  }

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

  function add(text: string, sectionId: string) {
    const result = addWords(queue.getSnapshot(), text, sectionId)

    if (!result.added.length) return result.message

    queue.change((latest) => addWords(latest, text, sectionId).words)
    toast.success(result.message)

    return ''
  }

  function remove(gone: string[]) {
    const previous = queue.getSnapshot()

    const positions = previous.flatMap((section) =>
      section.words.flatMap((word, index) =>
        gone.includes(word) ? [{ sectionId: section.id, word, index }] : [],
      ),
    )

    if (!positions.length) return

    queue.change((latest) => removeWords(latest, gone))
    setSelected([])

    toast(
      positions.length === 1
        ? `Deleted ${positions[0]?.word}`
        : `Deleted ${positions.length} words`,
      {
        icon: <Trash2Icon className="size-4" />,
        action: {
          label: 'Undo',
          onClick: () => queue.change((latest) => restoreWords(latest, positions)),
        },
      },
    )
  }

  function move(targets: string[], toSectionId: string) {
    const previous = queue.getSnapshot()
    const destination = previous.find((section) => section.id === toSectionId)

    const positions = previous.flatMap((section) =>
      section.id === toSectionId
        ? []
        : section.words.flatMap((word, index) =>
            targets.includes(word) ? [{ sectionId: section.id, word, index }] : [],
          ),
    )

    if (!destination || !positions.length) return

    const moved = positions.map(({ word }) => word)

    queue.change((latest) => moveWords(latest, moved, toSectionId))
    setSelected([])

    toast(
      positions.length === 1
        ? `Moved ${positions[0]?.word} to ${destination.name}`
        : `Moved ${positions.length} words to ${destination.name}`,
      {
        icon: <FolderInputIcon className="size-4" />,
        action: {
          label: 'Undo',
          onClick: () => queue.change((latest) => undoMove(latest, positions, toSectionId)),
        },
      },
    )
  }

  function moveFromMenu(targets: string[], toSectionId: string) {
    const staying = queue.getSnapshot().find((section) => section.id === toSectionId)?.words ?? []

    const moved = targets.filter((word) => !staying.includes(word))

    if (!moved.length) return

    move(targets, toSectionId)

    requestAnimationFrame(() => {
      const word = moved.find((item) => nodes.current.has(item))

      if (word) focusWord(word)
      else {
        const toggle = board.current?.querySelector<HTMLElement>(
          `[data-section-toggle="${CSS.escape(toSectionId)}"]`,
        )

        if (toggle) toggle.focus()
        else input.current?.focus()
      }
    })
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

  function saveSection(id: string, name: string, create = false) {
    const change = (latest: readonly DictionarySection[]) =>
      create
        ? [...latest, { id, name, words: [] }]
        : latest.map((section) => (section.id === id ? { ...section, name } : section))

    const result = requests.saveDictionary.input.safeParse({
      dictionary: change(queue.getSnapshot()),
    })

    if (!result.success) return result.error.issues[0]?.message ?? 'Invalid section'

    queue.change(change)
    setCreating(false)

    return ''
  }

  function deleteSection(section: DictionarySection, deletion: SectionDeletion) {
    const index = queue.getSnapshot().findIndex((item) => item.id === section.id)

    queue.change((latest) =>
      deletion === 'move-to-general'
        ? moveSectionToGeneral(latest, section.id)
        : latest.filter((item) => item.id !== section.id),
    )

    setDeleting(null)

    toast(
      deletion === 'move-to-general'
        ? `Deleted ${section.name}, moved ${section.words.length} ${section.words.length === 1 ? 'word' : 'words'} to General`
        : `Deleted ${section.name}`,
      {
        action: {
          label: 'Undo',
          onClick: () =>
            queue.change((latest) =>
              deletion === 'move-to-general'
                ? undoSectionMove(latest, section, index)
                : restoreSection(latest, section, index),
            ),
        },
      },
    )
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
      if (!shown.includes(other)) continue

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
    <div className="-mb-2 flex h-[max(240px,calc(100cqh-28px))] min-h-0 flex-col gap-3">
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
      <Card size="flush" className="min-h-0 flex-1">
        <div className="z-2 shrink-0 border-b">
          <InputGroup variant="board">
            <InputGroupAddon>
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              ref={input}
              variant="board"
              aria-label="Find a word"
              placeholder="Find a word"
              value={query}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Escape') {
                  event.stopPropagation()
                  setQuery('')
                }
                if (event.key === 'ArrowDown') {
                  event.preventDefault()
                  focusWord(shown[0])
                }
              }}
            />
            <InputGroupAddon align="inline-end">
              <Kbd>⌘F</Kbd>
            </InputGroupAddon>
          </InputGroup>
        </div>
        <div
          ref={board}
          data-testid="dictionary-board"
          className="relative min-h-0 flex-1 overflow-auto px-4 pt-4.5 pb-6"
          onPointerDown={startBox}
          onClickCapture={(event) => {
            if (!suppressClick.current) return

            suppressClick.current = false
            event.preventDefault()
            event.stopPropagation()
          }}
        >
          {box && (
            <SelectionBox
              style={{
                left: box.left,
                top: box.top,
                width: box.right - box.left,
                height: box.bottom - box.top,
              }}
            />
          )}
          <div className="flex min-h-full flex-col">
            {noMatch ? (
              <Empty>
                <EmptyHeader>
                  <EmptyDescription>No words match “{needle}”</EmptyDescription>
                </EmptyHeader>
                <EmptyContent>
                  <Button
                    variant="secondary"
                    disabled={!!wordProblem(needle)}
                    onClick={() => {
                      const error = add(needle, generalSectionId)

                      if (error) toast.error(error)
                      else {
                        setQuery('')
                        setOpen(generalSectionId, true)
                      }
                    }}
                  >
                    <PlusIcon />
                    Add to General
                  </Button>
                </EmptyContent>
              </Empty>
            ) : sections.length === 1 && !words.length ? (
              <EmptyDictionary onAdd={() => add('Claude Code', generalSectionId)} />
            ) : (
              <DndContext
                sensors={sensors}
                collisionDetection={dictionaryCollision}
                modifiers={[sectionsOnVerticalAxis]}
                accessibility={{
                  announcements: {
                    onDragStart: ({ active }) => {
                      const section = sections.find(
                        (item) => item.id === active.data.current?.sectionId,
                      )

                      return active.data.current?.type === 'section'
                        ? `Picked up section ${section?.name}.`
                        : `Picked up ${active.data.current?.word}.`
                    },
                    onDragOver: ({ active, over }) => {
                      const destination = sections.find(
                        (section) => section.id === over?.data.current?.sectionId,
                      )

                      if (active.data.current?.type === 'section') {
                        const section = sections.find(
                          (item) => item.id === active.data.current?.sectionId,
                        )

                        return destination
                          ? `Moved ${section?.name} to position ${sections.indexOf(destination) + 1} of ${sections.length}.`
                          : undefined
                      }

                      return destination ? `Move to ${destination.name}.` : 'Outside any section.'
                    },
                    onDragEnd: ({ active, over }) => {
                      const destination = sections.find(
                        (section) => section.id === over?.data.current?.sectionId,
                      )

                      if (active.data.current?.type === 'section') {
                        const section = sections.find(
                          (item) => item.id === active.data.current?.sectionId,
                        )

                        return destination
                          ? `Dropped section ${section?.name} at position ${sections.indexOf(destination) + 1} of ${sections.length}.`
                          : `Move cancelled for section ${section?.name}.`
                      }

                      return destination
                        ? `Dropped ${active.data.current?.word} on ${destination.name}.`
                        : `Move cancelled for ${active.data.current?.word}.`
                    },
                    onDragCancel: ({ active }) => {
                      const section = sections.find(
                        (item) => item.id === active.data.current?.sectionId,
                      )

                      return active.data.current?.type === 'section'
                        ? `Move cancelled for section ${section?.name}.`
                        : `Move cancelled for ${active.data.current?.word}.`
                    },
                  },
                  screenReaderInstructions: {
                    draggable:
                      'To move a word with the keyboard, open its menu with Shift F10 and choose Move to. To reorder a section, open its Actions menu and choose Move up or Move down.',
                  },
                }}
                onDragStart={({ active }) => {
                  if (active.data.current?.type === 'section') {
                    setDragging({ type: 'section', sectionId: active.data.current.sectionId })
                  } else if (active.data.current?.type === 'word') {
                    const word: string = active.data.current.word

                    setDragging({
                      type: 'word',
                      word,
                      targets: selection.includes(word) ? selection : [word],
                    })
                  }
                }}
                onDragCancel={() => setDragging(null)}
                onDragEnd={({ over }) => {
                  if (dragging?.type === 'section' && over?.data.current?.type === 'section') {
                    const destinationId: string = over.data.current.sectionId

                    if (!needle && destinationId !== dragging.sectionId)
                      queue.change((latest) =>
                        moveSection(
                          latest,
                          dragging.sectionId,
                          latest.findIndex((section) => section.id === destinationId),
                        ),
                      )
                  } else if (
                    dragging?.type === 'word' &&
                    over?.data.current?.type === 'word-target'
                  ) {
                    move(dragging.targets, over.data.current.sectionId)
                  }

                  setDragging(null)
                }}
              >
                <SortableContext
                  items={shownSections.map((section) => sectionSortableId(section.id))}
                  strategy={verticalListSortingStrategy}
                >
                  <div
                    role="listbox"
                    aria-label="Dictionary words"
                    aria-multiselectable="true"
                    className="relative flex flex-col gap-6"
                  >
                    {shownSections.map((section) => (
                      <SortableSection
                        key={section.id}
                        section={sections.find((item) => item.id === section.id) ?? section}
                        wordOrder={JSON.stringify(section.words)}
                        open={!isFolded(section.id)}
                        onOpenChange={(open) => setOpen(section.id, open)}
                        disabled={!!needle}
                        first={sections[0]?.id === section.id}
                        last={sections.at(-1)?.id === section.id}
                        onMoveUp={() =>
                          queue.change((latest) =>
                            moveSection(
                              latest,
                              section.id,
                              latest.findIndex((item) => item.id === section.id) - 1,
                            ),
                          )
                        }
                        onMoveDown={() =>
                          queue.change((latest) =>
                            moveSection(
                              latest,
                              section.id,
                              latest.findIndex((item) => item.id === section.id) + 1,
                            ),
                          )
                        }
                        onRename={(name) => saveSection(section.id, name)}
                        onDelete={() => {
                          const original = queue
                            .getSnapshot()
                            .find((item) => item.id === section.id)

                          if (original) {
                            if (original.words.length) setDeleting(original)
                            else deleteSection(original, 'delete-words')
                          }
                        }}
                      >
                        {section.words.map((word) => (
                          <BoardChip
                            key={word}
                            word={word}
                            query={needle}
                            selected={selection.includes(word)}
                            targets={
                              selection.length > 1 && selection.includes(word) ? selection : [word]
                            }
                            destinations={sections.filter((item) => item.id !== section.id)}
                            onMove={moveFromMenu}
                            tabIndex={-1}
                            register={(node) => {
                              if (node) {
                                nodes.current.set(word, node)

                                node.tabIndex =
                                  word ===
                                  (shown.includes(focused.current) ? focused.current : shown[0])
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
                              else if (event.metaKey || event.ctrlKey || selection.length)
                                toggle(word)
                              else anchor.current = word
                            }}
                            onKeyDown={(event) => keydown(event, word)}
                            onCopy={(list) => void copy(list)}
                            onDelete={remove}
                            onRemove={() => remove([word])}
                            onRename={(to, refocus) => rename(word, to, refocus)}
                          />
                        ))}
                        <SectionAddWord
                          section={section}
                          words={words}
                          onAdd={(text) => add(text, section.id)}
                        />
                      </SortableSection>
                    ))}
                  </div>
                </SortableContext>
                {/* A mounted overlay stops a dragged section from following the pointer. */}
                {dragging?.type === 'word' && (
                  <DragOverlay dropAnimation={null}>
                    <WordTag variant="overlay">
                      <span className="truncate">{dragging.word}</span>
                      <XIcon className="size-3.5" />
                    </WordTag>
                  </DragOverlay>
                )}
              </DndContext>
            )}
            <div className="mt-6">
              {creating ? (
                <SectionNameEditor
                  onSave={(name) => saveSection(crypto.randomUUID(), name, true)}
                  onCancel={() => setCreating(false)}
                />
              ) : (
                <Button
                  variant="dashed"
                  className="w-full justify-start"
                  onClick={() => setCreating(true)}
                >
                  <PlusIcon />
                  New section
                </Button>
              )}
            </div>
          </div>
        </div>
        {(!!words.length || sections.length > 1) && (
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
                {words.length > 1 && (
                  <span className="flex items-center gap-1 text-xs text-muted-foreground">
                    Drag to select · <Kbd>⌘</Kbd> click · <Kbd>⇧</Kbd> range
                  </span>
                )}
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

                      try {
                        localStorage.setItem(preference, value)
                      } catch {
                        // Keep sorting usable when browser storage is unavailable.
                      }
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
      </Card>
      <AlertDialog
        open={!!deleting}
        onOpenChange={(open) => {
          if (!open) setDeleting(null)
        }}
      >
        <AlertDialogContent size="lg">
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleting?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This section has {deleting?.words.length}{' '}
              {deleting?.words.length === 1 ? 'word' : 'words'}. Move them to General or delete them
              with the section. Either choice can be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="outline"
              onClick={() => {
                if (deleting) deleteSection(deleting, 'move-to-general')
              }}
            >
              Move words to General
            </AlertDialogAction>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (deleting) deleteSection(deleting, 'delete-words')
              }}
            >
              Delete {deleting?.words.length} {deleting?.words.length === 1 ? 'word' : 'words'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function EmptyDictionary({ onAdd }: { onAdd: () => void }) {
  return (
    <Empty>
      <EmptyMedia className="w-full max-w-105">
        <Card size="flush" lifted className="w-full text-left">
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
        </Card>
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
