import * as React from 'react'

import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'

type Option<Value extends string = string> = {
  value: Value
  label: string
  icon?: React.ReactNode
  hint?: string
  description?: string
  group?: string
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

export { OptionSelect, type Option }
