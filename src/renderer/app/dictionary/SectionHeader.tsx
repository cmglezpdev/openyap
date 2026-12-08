import { useId, useRef, useState } from 'react'
import type { useSortable } from '@dnd-kit/sortable'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  CheckIcon,
  ChevronRightIcon,
  MoreHorizontalIcon,
  PencilIcon,
  Trash2Icon,
  XIcon,
} from 'lucide-react'
import type { DictionarySection } from '@shared/dictionary/dictionary'
import { generalSectionId } from '@shared/dictionary/dictionary'
import { Button } from '@/components/ui/button'
import { CollapsibleTrigger } from '@/components/ui/collapsible'
import { Input } from '@/components/ui/input'
import { FieldError } from '@/components/ui/field'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'

function focusAndSelect(node: HTMLInputElement | null) {
  node?.focus()
  node?.select()
}

export function SectionNameEditor({
  name = '',
  onSave,
  onCancel,
}: {
  name?: string
  onSave: (name: string) => string
  onCancel: () => void
}) {
  const errorId = useId()
  const [text, setText] = useState(name)
  const [error, setError] = useState('')

  return (
    <form
      className="min-w-0 flex-1"
      onSubmit={(event) => {
        event.preventDefault()
        if (!text.trim()) onCancel()
        else setError(onSave(text.trim()))
      }}
    >
      <div className="flex items-center gap-1">
        <Input
          variant="inline"
          aria-label={name ? `Rename ${name}` : 'Section name'}
          aria-invalid={!!error}
          aria-describedby={error ? errorId : undefined}
          value={text}
          ref={focusAndSelect}
          onChange={(event) => {
            setText(event.target.value)
            setError('')
          }}
          onKeyDown={(event) => {
            if (event.nativeEvent.isComposing) return
            if (event.key === 'Escape') {
              event.preventDefault()
              onCancel()
            }
          }}
        />
        <Button type="submit" variant="ghost" size="icon-xs" aria-label="Save section">
          <CheckIcon />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="Cancel section edit"
          onClick={onCancel}
        >
          <XIcon />
        </Button>
      </div>
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </form>
  )
}

export function SectionHeader({
  section,
  onRename,
  onDelete,
  onMoveUp,
  onMoveDown,
  first,
  last,
  drag,
  dragDisabled,
}: {
  section: DictionarySection
  onRename: (name: string) => string
  onDelete: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  first: boolean
  last: boolean
  drag: Pick<ReturnType<typeof useSortable>, 'setActivatorNodeRef' | 'listeners' | 'attributes'>
  dragDisabled: boolean
}) {
  const [editing, setEditing] = useState(false)
  const editNext = useRef(false)

  return (
    <div
      ref={drag.setActivatorNodeRef}
      data-section-header={section.id}
      data-drag-disabled={dragDisabled || editing}
      className="mb-2 flex min-h-7 cursor-grab items-center gap-2 data-[drag-disabled=true]:cursor-auto"
      aria-describedby={drag.attributes['aria-describedby']}
      onPointerDown={(event) => {
        if (editing || !event.currentTarget.contains(event.target as Node)) return

        drag.listeners?.onPointerDown?.(event)
      }}
    >
      <CollapsibleTrigger
        render={
          <Button
            variant="section-toggle"
            size="icon-xs"
            aria-label={`Toggle ${section.name}`}
            data-section-toggle={section.id}
          />
        }
      >
        <ChevronRightIcon />
      </CollapsibleTrigger>
      {editing ? (
        <SectionNameEditor
          name={section.name}
          onCancel={() => setEditing(false)}
          onSave={(name) => {
            const error = onRename(name)

            if (!error) setEditing(false)

            return error
          }}
        />
      ) : (
        <>
          <h3 className="min-w-0 truncate text-sm font-medium">{section.name}</h3>
          <span className="text-xs text-muted-foreground">{section.words.length}</span>
          {section.id !== generalSectionId && (
            <DropdownMenu
              onOpenChangeComplete={(open) => {
                if (!open && editNext.current) {
                  editNext.current = false
                  setEditing(true)
                }
              }}
            >
              <DropdownMenuTrigger
                render={
                  <Button
                    variant="ghost"
                    size="icon-xs"
                    aria-label={`Actions for ${section.name}`}
                  />
                }
              >
                <MoreHorizontalIcon />
              </DropdownMenuTrigger>
              <DropdownMenuContent finalFocus={() => (editNext.current ? false : true)}>
                <DropdownMenuItem disabled={first} onClick={onMoveUp}>
                  <ArrowUpIcon />
                  Move up
                </DropdownMenuItem>
                <DropdownMenuItem disabled={last} onClick={onMoveDown}>
                  <ArrowDownIcon />
                  Move down
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    editNext.current = true
                  }}
                >
                  <PencilIcon />
                  Rename
                </DropdownMenuItem>
                <DropdownMenuItem variant="destructive" onClick={onDelete}>
                  <Trash2Icon />
                  Delete
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </>
      )}
    </div>
  )
}
