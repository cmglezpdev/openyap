import * as React from 'react'
import { Select as SelectPrimitive } from '@base-ui/react/select'
import { cn } from 'cn'
import { CheckIcon, ChevronsUpDownIcon } from 'lucide-react'

const Select = SelectPrimitive.Root

function SelectValue({ className, variant = 'default', ...props }: SelectPrimitive.Value.Props & { variant?: 'default' | 'truncate' }) {
  return (
    <SelectPrimitive.Value
      data-slot="select-value"
      className={cn(
        'min-w-0 flex-1 items-center gap-2 text-left data-placeholder:text-muted-foreground',
        variant === 'truncate' ? 'block truncate' : 'flex',
        className
      )}
      {...props}
    />
  )
}

const selectTriggerClassName =
  "inline-flex min-w-0 items-center gap-2 rounded-lg border border-input bg-input/30 pr-2 pl-2.5 text-sm whitespace-nowrap text-foreground press outline-none select-none hover:bg-input/50 focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive/50 aria-invalid:ring-3 aria-invalid:ring-destructive/40 data-popup-open:bg-input/50 data-[size=default]:h-8 data-[size=sm]:h-7 data-[size=sm]:rounded-[min(var(--radius-md),12px)] data-[size=sm]:text-xs [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"

function SelectChevron() {
  return (
    <ChevronsUpDownIcon
      aria-hidden="true"
      className="size-3.5 text-muted-foreground transition-transform duration-420 ease-spring in-data-popup-open:scale-y-120"
    />
  )
}

function SelectTrigger({
  className,
  size = 'default',
  variant = 'default',
  children,
  ...props
}: SelectPrimitive.Trigger.Props & {
  size?: 'sm' | 'default'
  variant?: 'default' | 'input-group'
}) {
  return (
    <SelectPrimitive.Trigger
      data-slot="select-trigger"
      data-size={size}
      className={cn(selectTriggerClassName, variant === 'input-group' && 'max-w-40 border-0 bg-transparent dark:bg-transparent', className)}
      {...props}
    >
      {children}
      <SelectChevron />
    </SelectPrimitive.Trigger>
  )
}

function SelectContent({
  className,
  children,
  side = 'bottom',
  sideOffset = 4,
  align = 'start',
  ...props
}: SelectPrimitive.Popup.Props &
  Pick<SelectPrimitive.Positioner.Props, 'align' | 'side' | 'sideOffset'>) {
  return (
    <SelectPrimitive.Portal>
      <SelectPrimitive.Positioner
        side={side}
        sideOffset={sideOffset}
        align={align}
        alignItemWithTrigger={false}
        className="isolate z-50 outline-none"
      >
        <SelectPrimitive.Popup
          data-slot="select-content"
          className={cn(
            'popup max-h-(--available-height) min-w-(--anchor-width) overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-popover outline-none [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]',
            className
          )}
          {...props}
        >
          <SelectPrimitive.List>{children}</SelectPrimitive.List>
        </SelectPrimitive.Popup>
      </SelectPrimitive.Positioner>
    </SelectPrimitive.Portal>
  )
}

const SelectGroup = SelectPrimitive.Group

function SelectLabel({
  className,
  ...props
}: SelectPrimitive.GroupLabel.Props) {
  return (
    <SelectPrimitive.GroupLabel
      data-slot="select-label"
      className={cn(
        'px-1.75 py-1 text-xs leading-4 text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}

// The text of an option, with an optional second line. Select and Command share it.
function OptionBody({
  children,
  description,
}: {
  children: React.ReactNode
  description?: React.ReactNode
}) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate">{children}</span>
      {description && (
        <span className="block truncate text-xs leading-4 text-muted-foreground">
          {description}
        </span>
      )}
    </span>
  )
}

function OptionHint({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="option-hint"
      className={cn(
        'pl-3 text-xs text-muted-foreground tabular-nums',
        className
      )}
      {...props}
    />
  )
}

function SelectItem({
  className,
  children,
  icon,
  hint,
  description,
  ...props
}: SelectPrimitive.Item.Props & {
  icon?: React.ReactNode
  hint?: React.ReactNode
  description?: React.ReactNode
}) {
  return (
    <SelectPrimitive.Item
      data-slot="select-item"
      className={cn(
        "flex w-full scroll-my-1 items-center gap-2 rounded-md p-1.75 text-sm leading-4.5 outline-hidden select-none data-disabled:pointer-events-none data-disabled:opacity-50 data-highlighted:bg-accent data-highlighted:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {icon}
      <OptionBody description={description}>
        <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
      </OptionBody>
      {hint !== undefined && <OptionHint>{hint}</OptionHint>}
      <SelectPrimitive.ItemIndicator
        keepMounted
        className="transition-[scale,opacity] duration-[420ms,120ms] ease-pop not-data-[selected]:scale-40 not-data-[selected]:opacity-0"
      >
        <CheckIcon />
      </SelectPrimitive.ItemIndicator>
    </SelectPrimitive.Item>
  )
}

export {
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
}
