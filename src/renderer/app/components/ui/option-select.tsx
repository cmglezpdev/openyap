import * as React from 'react'

import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandMatch,
} from '@/components/ui/command'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover'
import {
  OptionBody,
  OptionHint,
  Select,
  SelectChevron,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  selectTriggerClassName,
  SelectValue,
} from '@/components/ui/select'
import { cn } from 'cn'

type Option<Value extends string = string> = {
  value: Value
  label: string
  icon?: React.ReactNode
  hint?: string
  description?: string
  group?: string
  /** More text that the search of a searchable select finds. */
  keywords?: string[]
  disabled?: boolean
}

type OptionSelectProps<Value extends string> = {
  options: readonly Option<Value>[]
  value: Value | null
  onValueChange: (value: Value) => void
  /** The accessible name of the control. The chosen option is added to it. */
  label: string
  placeholder?: string
  size?: 'sm' | 'default'
  align?: 'start' | 'center' | 'end'
  disabled?: boolean
  className?: string
  contentClassName?: string
}

function groupsOf<Value extends string>(options: readonly Option<Value>[]) {
  const groups: { label: string; options: Option<Value>[] }[] = []

  for (const option of options) {
    const last = groups.at(-1)
    const label = option.group ?? ''

    if (last?.label === label) last.options.push(option)
    else groups.push({ label, options: [option] })
  }

  return groups
}

function ChosenOption({
  option,
  placeholder,
}: {
  option: Option | undefined
  placeholder: string
}) {
  if (!option)
    return <span className="truncate text-muted-foreground">{placeholder}</span>

  return (
    <>
      {option.icon}
      <span className="truncate">{option.label}</span>
    </>
  )
}

// A select that is made from a list of options.
function OptionSelect<Value extends string>({
  options,
  value,
  onValueChange,
  label,
  placeholder = 'Choose',
  size,
  align,
  disabled,
  className,
  contentClassName,
}: OptionSelectProps<Value>) {
  const chosen = options.find((option) => option.value === value)

  return (
    <Select
      items={options}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onValueChange(next)
      }}
    >
      <SelectTrigger
        size={size}
        className={className}
        aria-label={chosen ? `${label}: ${chosen.label}` : label}
      >
        <SelectValue>
          <ChosenOption option={chosen} placeholder={placeholder} />
        </SelectValue>
      </SelectTrigger>
      <SelectContent align={align} className={contentClassName}>
        {groupsOf(options).map((group) => (
          <SelectGroup key={group.label}>
            {group.label && <SelectLabel>{group.label}</SelectLabel>}
            {group.options.map((option) => (
              <SelectItem
                key={option.value}
                value={option.value}
                label={option.label}
                icon={option.icon}
                hint={option.hint}
                description={option.description}
                disabled={option.disabled}
              >
                {option.label}
              </SelectItem>
            ))}
          </SelectGroup>
        ))}
      </SelectContent>
    </Select>
  )
}

// The same control with a search field over the options, for long lists.
function SearchSelect<Value extends string>({
  options,
  value,
  onValueChange,
  label,
  placeholder = 'Choose',
  searchPlaceholder = 'Search',
  empty = 'No results',
  size = 'default',
  align = 'start',
  disabled,
  className,
  contentClassName,
}: OptionSelectProps<Value> & { searchPlaceholder?: string; empty?: string }) {
  const [open, setOpen] = React.useState(false)
  const chosen = options.find((option) => option.value === value)

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        data-size={size}
        disabled={disabled}
        className={cn(selectTriggerClassName, className)}
        aria-label={chosen ? `${label}: ${chosen.label}` : label}
      >
        <span className="flex min-w-0 flex-1 items-center gap-2 text-left">
          <ChosenOption option={chosen} placeholder={placeholder} />
        </span>
        <SelectChevron />
      </PopoverTrigger>
      <PopoverContent
        flush
        align={align}
        aria-label={label}
        className={cn('min-w-(--anchor-width)', contentClassName)}
      >
        <Command label={label} defaultValue={value ?? undefined}>
          <CommandInput placeholder={searchPlaceholder} />
          <CommandList>
            <CommandEmpty>{empty}</CommandEmpty>
            {groupsOf(options).map((group) => (
              <CommandGroup
                key={group.label}
                heading={group.label || undefined}
              >
                {group.options.map((option) => (
                  <CommandItem
                    key={option.value}
                    value={option.value}
                    keywords={[
                      option.label,
                      option.description ?? '',
                      option.group ?? '',
                      ...(option.keywords ?? []),
                    ]}
                    disabled={option.disabled}
                    checked={option.value === value}
                    onSelect={() => {
                      setOpen(false)
                      onValueChange(option.value)
                    }}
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
              </CommandGroup>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

export { OptionSelect, SearchSelect, type Option }
