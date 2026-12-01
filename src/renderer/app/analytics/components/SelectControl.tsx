import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'

export function SelectControl<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: readonly { value: T; label: string }[]
  onChange(value: T): void
}) {
  return (
    <label className="flex flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <NativeSelect
        aria-label={label}
        className="text-foreground"
        value={value}
        onChange={(event) => {
          const selected = options.find((option) => option.value === event.target.value)

          if (selected) onChange(selected.value)
        }}
      >
        {options.map((option) => (
          <NativeSelectOption key={option.value} value={option.value}>
            {option.label}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </label>
  )
}
