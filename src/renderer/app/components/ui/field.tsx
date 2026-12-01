import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'

import { Label } from '@/components/ui/label'

const fieldVariants = cva('group/field flex min-w-0', {
  variants: {
    orientation: {
      vertical: 'flex-col gap-2',
      horizontal: 'items-center justify-between gap-4',
    },
  },
  defaultVariants: {
    orientation: 'vertical',
  },
})

function Field({
  className,
  orientation,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof fieldVariants>) {
  return (
    <div
      role="group"
      data-slot="field"
      className={cn(fieldVariants({ orientation }), className)}
      {...props}
    />
  )
}

// The label and its description, next to a control.
function FieldContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="field-content"
      className={cn('flex min-w-0 flex-1 flex-col gap-1', className)}
      {...props}
    />
  )
}

function FieldLabel({
  className,
  size = 'default',
  ...props
}: React.ComponentProps<typeof Label> & { size?: 'sm' | 'default' }) {
  return (
    <Label
      data-slot="field-label"
      className={cn(size === 'sm' && 'text-xs text-muted-foreground', className)}
      {...props}
    />
  )
}

function FieldDescription({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      data-slot="field-description"
      className={cn('text-xs leading-4 text-muted-foreground', className)}
      {...props}
    />
  )
}

function FieldError({ className, ...props }: React.ComponentProps<'p'>) {
  return (
    <p
      role="alert"
      data-slot="field-error"
      className={cn('text-xs leading-4 text-destructive', className)}
      {...props}
    />
  )
}

export { Field, FieldContent, FieldLabel, FieldDescription, FieldError }
