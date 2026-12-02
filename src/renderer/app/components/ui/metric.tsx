import { cn } from 'cn'
import { RadioGroup, RadioGroupOption } from '@/components/ui/radio-group'

// Numbers side by side. The chosen one is underlined, and the line glides between them.
function MetricGroup({
  className,
  children,
  ...props
}: React.ComponentProps<typeof RadioGroup>) {
  return (
    <RadioGroup
      data-slot="metric-group"
      className={cn('marker-scope gap-0 border-b', className)}
      {...props}
    >
      <span
        aria-hidden="true"
        className="marker bg-foreground/5 shadow-[inset_0_-2px_var(--foreground)]"
      />
      {children}
    </RadioGroup>
  )
}

function MetricOption({
  className,
  ...props
}: Omit<
  React.ComponentProps<typeof RadioGroupOption>,
  'className' | 'nativeButton' | 'render'
> & { className?: string }) {
  return (
    <RadioGroupOption
      nativeButton
      render={<button type="button" />}
      className={cn(
        'group/metric grid min-w-0 grid-cols-[minmax(0,1fr)] gap-2 px-4 pt-3.5 pb-3 text-left transition-colors duration-160 outline-0 not-first-of-type:border-l hover:bg-foreground/3 focus-visible:outline-2 focus-visible:-outline-offset-3 focus-visible:outline-ring data-checked:marker-anchor @max-[760px]/page:gap-1.5 @max-[760px]/page:px-2 @max-[760px]/page:pt-3 @max-[760px]/page:pb-2.75 @max-[760px]/page:pl-3.5',
        className
      )}
      {...props}
    />
  )
}

export { MetricGroup, MetricOption }
