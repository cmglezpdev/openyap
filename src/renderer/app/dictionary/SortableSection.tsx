import { useDroppable } from '@dnd-kit/core'
import { useSortable } from '@dnd-kit/sortable'
import type { ComponentProps, ReactNode } from 'react'
import type { DictionarySection } from '@shared/dictionary/dictionary'
import { Collapsible, CollapsibleContent } from '@/components/ui/collapsible'
import { useFlip } from '@/lib/motion'
import { SectionHeader } from './SectionHeader'

export const sectionSortableId = (id: string) => `section:${id}`

export function SortableSection({
  section,
  open,
  onOpenChange,
  disabled,
  wordOrder,
  children,
  ...header
}: {
  section: DictionarySection
  open: boolean
  onOpenChange: (open: boolean) => void
  disabled: boolean
  wordOrder: string
  children: ReactNode
} & Pick<
  ComponentProps<typeof SectionHeader>,
  'first' | 'last' | 'onMoveUp' | 'onMoveDown' | 'onRename' | 'onDelete'
>) {
  const sortable = useSortable({
    id: sectionSortableId(section.id),
    data: { type: 'section', sectionId: section.id },
    disabled,
  })

  const drop = useDroppable({
    id: section.id,
    data: { type: 'word-target', sectionId: section.id },
  })

  const listRef = useFlip<HTMLDivElement>(wordOrder)

  return (
    <Collapsible
      ref={sortable.setNodeRef}
      open={open}
      onOpenChange={onOpenChange}
      style={{
        transform: sortable.transform
          ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)`
          : undefined,
        transition: sortable.transition,
        position: 'relative',
        zIndex: sortable.isDragging ? 1 : undefined,
      }}
    >
      <div
        ref={drop.setNodeRef}
        role="group"
        aria-label={section.name}
        data-drop-target={drop.isOver}
        data-section-dragging={sortable.isDragging}
        className="-m-2 rounded-lg p-2 transition-colors data-[drop-target=true]:bg-accent/60 data-[drop-target=true]:ring-2 data-[drop-target=true]:ring-ring data-[section-dragging=true]:bg-card data-[section-dragging=true]:shadow-md data-[section-dragging=true]:ring-1 data-[section-dragging=true]:ring-border"
      >
        <SectionHeader section={section} drag={sortable} dragDisabled={disabled} {...header} />
        <CollapsibleContent>
          <div ref={listRef} className="relative flex flex-wrap gap-2">
            {children}
          </div>
        </CollapsibleContent>
      </div>
    </Collapsible>
  )
}
