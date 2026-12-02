import { memo, useState } from 'react'
import type { CSSProperties } from 'react'
import { Minus } from 'lucide-react'
import { Panel } from '@/analytics/components/Panel'
import type { PlaceRow } from '@/analytics/domain/breakdown'
import type { PlaceKind } from '@/analytics/domain/rows'
import type { AnalyticsView } from '@/analytics/domain/view'
import { integer } from '@/analytics/format'
import {
  BarList,
  BarListBody,
  BarListHeader,
  BarListItem,
  BarListValue,
} from '@/components/ui/bar-list'
import { Button } from '@/components/ui/button'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { useFlip } from '@/lib/motion'
import { cn } from '@/lib/utils'

function PlaceList({
  kind,
  places,
  limit,
  chosen,
  onPick,
}: {
  kind: PlaceKind
  places: PlaceRow[]
  limit: number
  chosen: string[]
  onPick: (id: string) => void
}) {
  const [open, setOpen] = useState(false)
  const shown = open ? places : places.slice(0, limit)
  const max = Math.max(0, ...places.map((place) => place.words))
  const list = useFlip<HTMLDivElement>(shown.map((place) => place.id).join())

  return (
    <div className="animate-title">
      <BarList style={{ '--columns': '22px minmax(0,1fr) 64px 48px' } as CSSProperties}>
        <BarListHeader>
          <span className="col-span-2">{kind === 'app' ? 'App' : 'Project'}</span>
          <BarListValue>Dictations</BarListValue>
          <BarListValue main>Words</BarListValue>
        </BarListHeader>
        <BarListBody ref={list} aria-label={kind === 'app' ? 'Apps' : 'Projects'}>
          {shown.map((place) => (
            <BarListItem
              key={place.id}
              id={place.id}
              share={max ? place.words / max : 0}
              pressed={chosen.includes(place.id)}
              onClick={() => onPick(place.id)}
            >
              <span
                aria-hidden="true"
                className={cn(
                  'grid size-5 place-items-center rounded-sm bg-foreground/9 text-[11px] font-semibold',
                  place.none && 'text-muted-foreground',
                )}
              >
                {place.none ? <Minus className="size-3" /> : place.label.charAt(0).toUpperCase()}
              </span>
              <span className="truncate font-medium">{place.label}</span>
              <BarListValue>{integer(place.dictations)}</BarListValue>
              <BarListValue main>{integer(place.words)}</BarListValue>
            </BarListItem>
          ))}
        </BarListBody>
      </BarList>
      {places.length > limit && (
        <Button variant="ghost" size="xs" className="mt-1.5 -ml-2" onClick={() => setOpen(!open)}>
          {open ? 'Show less' : `Show all ${places.length}`}
        </Button>
      )}
    </div>
  )
}

/** The apps and projects that received the words. A press filters by one. */
export const PlacesPanel = memo(function PlacesPanel({
  view,
  chosen,
  onPick,
}: {
  view: AnalyticsView
  chosen: Record<PlaceKind, string[]>
  onPick: (kind: PlaceKind, id: string) => void
}) {
  const [kind, setKind] = useState<PlaceKind>('app')

  return (
    <Panel
      title="Where you dictate"
      action={
        <ToggleGroup
          variant="segmented"
          size="xs"
          aria-label="Group"
          value={[kind]}
          onValueChange={([next]) => next && setKind(next as PlaceKind)}
        >
          <ToggleGroupItem value="app">Apps</ToggleGroupItem>
          <ToggleGroupItem value="project">Projects</ToggleGroupItem>
        </ToggleGroup>
      }
    >
      <PlaceList
        key={kind}
        kind={kind}
        places={view.places[kind]}
        // As many places as fit beside the models, so both cards have one height.
        limit={Math.max(3, Math.min(5, view.models.length))}
        chosen={chosen[kind]}
        onPick={(id) => onPick(kind, id)}
      />
    </Panel>
  )
})
