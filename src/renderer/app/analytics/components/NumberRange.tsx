import { Input } from '@/components/ui/input'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import type { NumberFilter } from '@/analytics/domain/types'

export function NumberRange({
  label,
  value,
  onChange,
}: {
  label: string
  value: NumberFilter
  onChange(value: NumberFilter): void
}) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-xs text-muted-foreground">{label}</legend>
      <div className="flex items-center gap-2">
        <NativeSelect
          aria-label={`${label}: condition`}
          value={value.operator}
          onChange={(event) => {
            const operator = event.target.value

            if (operator === 'between' || operator === 'gt' || operator === 'lt')
              onChange({ ...value, operator })
          }}
        >
          <NativeSelectOption value="between">Between</NativeSelectOption>
          <NativeSelectOption value="gt">Greater than</NativeSelectOption>
          <NativeSelectOption value="lt">Less than</NativeSelectOption>
        </NativeSelect>
        <Input
          aria-label={`${label}: ${value.operator === 'between' ? 'minimum' : 'value'}`}
          type="number"
          min="0"
          step="any"
          placeholder={value.operator === 'between' ? 'Minimum' : 'Value'}
          value={value.min}
          onChange={(event) => {
            onChange({ ...value, min: event.target.value })
          }}
        />
        {value.operator === 'between' && (
          <>
            <span className="text-xs text-muted-foreground">to</span>
            <Input
              aria-label={`${label}: maximum`}
              type="number"
              min="0"
              step="any"
              placeholder="Maximum"
              value={value.max}
              onChange={(event) => {
                onChange({ ...value, max: event.target.value })
              }}
            />
          </>
        )}
      </div>
    </fieldset>
  )
}
