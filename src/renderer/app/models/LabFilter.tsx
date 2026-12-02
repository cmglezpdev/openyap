import { useLayoutEffect, useRef, useState } from 'react'
import { Ellipsis } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
} from '@/components/ui/command'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { OptionBody, OptionHint } from '@/components/ui/select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { visibleLabs } from './catalog'
import type { LabCount } from './catalog'

const chip = 36
const gap = 4

/** One toggle per lab. The labs that do not fit are in a menu. */
export function LabFilter({
  labs,
  pressed,
  onChange,
}: {
  labs: readonly LabCount[]
  pressed: readonly string[]
  onChange: (labs: string[]) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const [room, setRoom] = useState(labs.length)

  useLayoutEffect(() => {
    const element = box.current

    if (!element) return

    const measure = () => {
      // The page was hidden.
      if (element.clientWidth) setRoom(Math.floor((element.clientWidth + gap) / (chip + gap)))
    }

    const observer = new ResizeObserver(measure)

    observer.observe(element)
    measure()

    return () => observer.disconnect()
  }, [])

  const few = labs.length <= 9
  const overflow = labs.length > room
  const shown = overflow ? visibleLabs(labs, pressed, room - 1) : labs

  return (
    <div ref={box} className="@container/labs flex gap-1" role="group" aria-label="Labs">
      <ToggleGroup
        multiple
        variant="filter"
        size="sm"
        spacing={1}
        aria-label="Labs"
        className="min-w-0"
        value={[...pressed]}
        onValueChange={(next) => {
          const hidden = pressed.filter((lab) => !shown.some(({ id }) => id === lab))

          onChange([...hidden, ...next])
        }}
      >
        {shown.map((lab) => (
          <Tooltip key={lab.id}>
            <TooltipTrigger
              render={
                <ToggleGroupItem
                  value={lab.id}
                  aria-label={`${lab.name}, ${lab.count}`}
                  className={few ? undefined : 'w-11 min-w-9 shrink'}
                />
              }
            >
              <Logo id={lab.id} className="size-3.5" />
              {few && <span className="hidden @min-[780px]/labs:inline">{lab.name}</span>}
            </TooltipTrigger>
            <TooltipContent>
              {lab.name} · {lab.count}
            </TooltipContent>
          </Tooltip>
        ))}
      </ToggleGroup>
      {overflow && (
        <Popover>
          <PopoverTrigger render={<Button variant="ghost" size="icon-sm" aria-label="All labs" />}>
            <Ellipsis />
          </PopoverTrigger>
          <PopoverContent flush align="end" aria-label="All labs" className="w-58">
            <Command label="All labs">
              <CommandInput placeholder="Search labs" />
              <CommandList>
                <CommandEmpty>No lab matches</CommandEmpty>
                {labs.map((lab) => (
                  <CommandItem
                    key={lab.id}
                    value={lab.id}
                    keywords={[lab.name]}
                    indicator="box"
                    checked={pressed.includes(lab.id)}
                    onSelect={() =>
                      onChange(
                        pressed.includes(lab.id)
                          ? pressed.filter((id) => id !== lab.id)
                          : [...pressed, lab.id],
                      )
                    }
                  >
                    <Logo id={lab.id} />
                    <OptionBody>
                      <CommandMatch>{lab.name}</CommandMatch>
                    </OptionBody>
                    <OptionHint>{lab.count}</OptionHint>
                  </CommandItem>
                ))}
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>
      )}
    </div>
  )
}
