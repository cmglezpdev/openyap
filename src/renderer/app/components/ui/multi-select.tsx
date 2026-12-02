import * as React from 'react'

import {
  Command,
  CommandEmpty,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
} from '@/components/ui/command'
import { type Option } from '@/components/ui/option-select'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  OptionBody,
  OptionHint,
  SelectChevron,
  selectTriggerClassName,
} from '@/components/ui/select'
import { cn } from 'cn'

// A select that keeps its list open and takes many options.
function MultiSelect({
  options,
  value,
  onToggle,
  label,
  all,
  noun,
  className,
  contentClassName,
}: {
  options: readonly Option[]
  value: readonly string[]
  onToggle: (value: string) => void
  /** The accessible name of the control. */
  label: string
  /** The text while nothing is chosen. */
  all: string
  /** One chosen option, such as model. */
  noun: string
  className?: string
  contentClassName?: string
}) {
  const chosen = options.filter((option) => value.includes(option.value))

  return (
    <Popover>
      <PopoverTrigger
        data-size="default"
        className={cn(selectTriggerClassName, className)}
        aria-label={`${label}, ${value.length ? `${value.length} chosen` : 'all'}`}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
          {value.length === 0 ? (
            <span className="truncate">{all}</span>
          ) : value.length === 1 ? (
            <>
              {chosen[0]?.icon}
              <span className="truncate">{chosen[0]?.label}</span>
            </>
          ) : (
            <>
              <span className="flex gap-1">
                {chosen.slice(0, 3).map((option) => (
                  <React.Fragment key={option.value}>
                    {option.icon}
                  </React.Fragment>
                ))}
              </span>
              <span className="truncate">
                {value.length} {noun}s
              </span>
            </>
          )}
        </span>
        <SelectChevron />
      </PopoverTrigger>
      <PopoverContent
        flush
        align="start"
        aria-label={label}
        className={cn('min-w-(--anchor-width)', contentClassName)}
      >
        <Command label={label}>
          <CommandInput placeholder={`Search ${noun}s`} />
          <CommandList>
            <CommandEmpty>Nothing matches</CommandEmpty>
            {options.map((option) => (
              <CommandItem
                key={option.value}
                value={option.value}
                keywords={[option.label, option.description ?? '']}
                indicator="box"
                checked={value.includes(option.value)}
                onSelect={() => onToggle(option.value)}
              >
                {option.icon}
                <OptionBody description={option.description}>
                  <CommandMatch>{option.label}</CommandMatch>
                </OptionBody>
                {option.hint !== undefined && (
                  <OptionHint>{option.hint}</OptionHint>
                )}
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export { MultiSelect }
