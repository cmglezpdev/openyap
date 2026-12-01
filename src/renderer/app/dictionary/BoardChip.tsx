import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, ReactNode } from 'react'
import { CopyIcon, PencilIcon, Trash2Icon, XIcon } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuShortcut,
} from '@/components/ui/dropdown-menu'
import { FieldError } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { plain } from './words'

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

export function BoardChip({
  word,
  query,
  roomy,
  selected,
  targets,
  tabIndex,
  register,
  onFocus,
  onClick,
  onKeyDown,
  onCopy,
  onDelete,
  onRemove,
  onRename,
}: {
  word: string
  query: string
  roomy: boolean
  selected: boolean
  /** The words that the menu acts on. */
  targets: string[]
  tabIndex: number
  register: (node: HTMLDivElement | null) => void
  onFocus: () => void
  onClick: (event: React.MouseEvent) => void
  onKeyDown: (event: KeyboardEvent<HTMLDivElement>) => void
  onCopy: (words: string[]) => void
  onDelete: (words: string[]) => void
  onRemove: () => void
  onRename: (text: string, refocus: boolean) => string
}) {
  const [editing, setEditing] = useState(false)
  const [menu, setMenu] = useState<'closed' | 'open' | 'closing'>('closed')
  const editNext = useRef(false)
  const [text, setText] = useState(word)
  const [error, setError] = useState('')
  const input = useRef<HTMLInputElement>(null)
  const node = useRef<HTMLDivElement | null>(null)
  const finishing = useRef(false)
  const hit = !query || plain(word).includes(plain(query))
  const at = plain(word).length === word.length ? plain(word).indexOf(plain(query)) : -1

  useEffect(() => {
    if (editing) {
      input.current?.focus()
      input.current?.select()
    }
  }, [editing])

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
      <div
        ref={(element) => {
          node.current = element
          register(element)
        }}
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
          if (event.key === 'Enter' || event.key === 'F2') {
            event.preventDefault()
            startEdit()
          } else onKeyDown(event)
        }}
        className={cn(
          'group/word relative inline-flex h-9 max-w-full items-center rounded-[calc(var(--radius)*1.1)] bg-linear-to-b from-(--dictionary-chip-top) to-(--dictionary-chip-bottom) px-3.5 text-[14px] font-medium tracking-[-0.01em] shadow-[inset_0_1px_0_var(--dictionary-chip-shine),0_0_0_1px_var(--border),0_2px_5px_-1px_var(--floating-shadow)] outline-none select-none transition-[translate,scale,opacity,box-shadow] duration-420 ease-spring hover:-translate-y-0.5 hover:shadow-[inset_0_1px_0_var(--dictionary-chip-shine),0_0_0_1px_var(--input),0_8px_14px_-5px_var(--floating-shadow)] focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card active:scale-96 motion-reduce:transform-none motion-reduce:transition-none',
          roomy && 'h-10.5 rounded-[calc(var(--radius)*1.3)] px-4.5 text-[15px]',
          !hit && 'opacity-36',
          selected && 'from-primary to-primary text-primary-foreground',
          editing && 'z-4 translate-none from-popover to-popover ring-1 ring-ring',
        )}
      >
        {editing ? (
          <>
            <Input
              ref={input}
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
              className="absolute -top-1.75 -right-1.75"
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
      </div>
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
