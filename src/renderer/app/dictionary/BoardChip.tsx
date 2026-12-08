import { useDraggable } from '@dnd-kit/core'
import type { DictionarySection } from '@shared/dictionary/dictionary'
import { useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { CopyIcon, FolderInputIcon, PencilIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
} from '@/components/ui/dropdown-menu'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { WordTag } from '@/components/ui/word-tag'
import { plain } from './sort'

// Shorter words fit in the narrowest window, so a full board mounts few tooltips.
const longWord = 24

function ChipLabel({ word, children }: { word: string; children: ReactNode }) {
  const label = useRef<HTMLSpanElement>(null)
  const [open, setOpen] = useState(false)

  if (word.length <= longWord) return <span className="truncate">{children}</span>

  return (
    <Tooltip
      open={open}
      onOpenChange={(next) => {
        const element = label.current

        setOpen(next && !!element && element.scrollWidth > element.clientWidth)
      }}
    >
      <TooltipTrigger render={<span ref={label} className="truncate" />}>{children}</TooltipTrigger>
      <TooltipContent>{word}</TooltipContent>
    </Tooltip>
  )
}

function focusAndSelect(input: HTMLInputElement | null) {
  input?.focus()
  input?.select()
}

export function BoardChip({
  word,
  query,
  selected,
  targets,
  destinations,
  tabIndex,
  register,
  onFocus,
  onClick,
  onKeyDown,
  onCopy,
  onDelete,
  onRemove,
  onMove,
  onRename,
}: {
  word: string
  query: string
  selected: boolean
  /** The words that the menu acts on. */
  targets: string[]
  destinations: Pick<DictionarySection, 'id' | 'name'>[]
  tabIndex: number
  register: (node: HTMLDivElement | null) => void
  onFocus: () => void
  onClick: (event: React.MouseEvent) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  onCopy: (words: string[]) => void
  onDelete: (words: string[]) => void
  onRemove: () => void
  onMove: (words: string[], sectionId: string) => void
  onRename: (text: string, refocus: boolean) => string
}) {
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState<'closed' | 'open' | 'closing'>('closed')

  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: `word:${word}`,
    data: { type: 'word', word },
    disabled: editing || menu !== 'closed',
  })

  const editNext = useRef(false)
  const [text, setText] = useState(word)
  const [error, setError] = useState('')
  const node = useRef<HTMLDivElement | null>(null)
  const finishing = useRef(false)
  const hit = !query || plain(word).includes(plain(query))
  const at = plain(word).length === word.length ? plain(word).indexOf(plain(query)) : -1

  function startEdit() {
    finishing.current = false
    setText(word)
    setError('')
    setEditing(true)
  }

  function finish(strict: boolean) {
    if (finishing.current) return

    const problem = onRename(text, strict)

    if (problem && strict) {
      setError(problem)

      return
    }

    finishing.current = true
    setEditing(false)
    if (strict) node.current?.focus()
  }

  return (
    <>
      <WordTag
        ref={(element) => {
          node.current = element
          register(element)
          setNodeRef(element)
        }}
        onPointerDown={(event) => {
          if (event.target instanceof HTMLElement && event.target.closest('button, input')) return

          listeners?.onPointerDown?.(event)
        }}
        aria-describedby={attributes['aria-describedby']}
        role="option"
        aria-label={word}
        aria-selected={selected}
        data-key={word}
        data-editing={editing}
        tabIndex={tabIndex}
        onFocus={onFocus}
        onClick={onClick}
        onDoubleClick={editing ? undefined : startEdit}
        onContextMenu={(event) => {
          if (editing) return

          event.preventDefault()
          node.current?.focus({ preventScroll: true })
          editNext.current = false
          setMenu('open')
        }}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return
          if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
            event.preventDefault()
            editNext.current = false
            setMenu('open')
          } else if (event.key === 'Enter' || event.key === 'F2') {
            event.preventDefault()
            startEdit()
          } else onKeyDown(event)
        }}
        selected={selected}
        editing={editing}
        dimmed={!hit || isDragging}
      >
        {editing ? (
          <>
            <Input
              ref={focusAndSelect}
              variant="chip"
              aria-label={`Edit ${word}`}
              aria-invalid={!!error}
              value={text}
              autoComplete="off"
              spellCheck={false}
              onChange={(event) => {
                setText(event.target.value)
                setError('')
              }}
              onClick={(event) => event.stopPropagation()}
              onBlur={() => finish(false)}
              onKeyDown={(event) => {
                event.stopPropagation()
                if (event.nativeEvent.isComposing) return
                if (event.key === 'Enter') {
                  event.preventDefault()
                  finish(true)
                }
                if (event.key === 'Escape') {
                  event.preventDefault()
                  finishing.current = true
                  setEditing(false)
                  node.current?.focus()
                }
              }}
            />
            {error && (
              <FieldError variant="popup" className="absolute top-full left-0 z-10 mt-2">
                {error}
              </FieldError>
            )}
          </>
        ) : (
          <>
            <ChipLabel word={word}>
              {query && at >= 0 ? (
                <>
                  {word.slice(0, at)}
                  <span className="underline decoration-1 underline-offset-3">
                    {word.slice(at, at + query.length)}
                  </span>
                  {word.slice(at + query.length)}
                </>
              ) : (
                word
              )}
            </ChipLabel>
            <Button
              variant="board-remove"
              size="icon-2xs"
              tabIndex={-1}
              aria-label={`Remove ${word}`}
              onClick={(event) => {
                event.stopPropagation()
                onRemove()
              }}
            >
              <XIcon />
            </Button>
          </>
        )}
      </WordTag>
      {menu !== 'closed' && (
        <DropdownMenu
          open={menu === 'open'}
          onOpenChange={(open) => setMenu(open ? 'open' : 'closing')}
          onOpenChangeComplete={(open) => {
            if (open) return

            setMenu('closed')
            if (editNext.current) startEdit()
          }}
        >
          <DropdownMenuContent
            anchor={node}
            finalFocus={() => (editNext.current ? false : node.current)}
            aria-label={`Actions for ${word}`}
          >
            {targets.length === 1 && (
              <DropdownMenuItem
                onClick={() => {
                  editNext.current = true
                }}
              >
                <PencilIcon />
                Edit
                <DropdownMenuShortcut>↵</DropdownMenuShortcut>
              </DropdownMenuItem>
            )}
            <DropdownMenuItem onClick={() => onCopy(targets)}>
              <CopyIcon />
              {targets.length === 1 ? 'Copy' : `Copy ${targets.length} words`}
            </DropdownMenuItem>
            {!!destinations.length && (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <FolderInputIcon />
                  Move to
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {destinations.map((section) => (
                    <DropdownMenuItem key={section.id} onClick={() => onMove(targets, section.id)}>
                      {section.name}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            )}
            <DropdownMenuItem variant="destructive" onClick={() => onDelete(targets)}>
              <Trash2Icon />
              {targets.length === 1 ? 'Delete' : `Delete ${targets.length} words`}
              <DropdownMenuShortcut>⌫</DropdownMenuShortcut>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      )}
    </>
  )
}
