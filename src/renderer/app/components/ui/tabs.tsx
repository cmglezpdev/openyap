import { Tabs as TabsPrimitive } from '@base-ui/react/tabs'
import { cn } from 'cn'

function Tabs({ className, ...props }: TabsPrimitive.Root.Props) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn('flex flex-col', className)}
      {...props}
    />
  )
}

function TabsList({
  className,
  variant = 'underline',
  children,
  ...props
}: TabsPrimitive.List.Props & { variant?: 'underline' | 'segmented' }) {
  return (
    <TabsPrimitive.List
      data-slot="tabs-list"
      data-variant={variant}
      activateOnFocus
      className={cn(
        'group/tabs-list flex marker-scope items-center',
        variant === 'underline' && 'gap-1 shadow-[inset_0_-1px_var(--border)]',
        variant === 'segmented' && 'w-fit rounded-md bg-input/30 p-0.5',
        className
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        data-slot="tabs-marker"
        className={cn(
          'marker',
          variant === 'underline'
            ? 'bg-foreground [clip-path:inset(calc(100%-2px)_10px_0_round_2px)]'
            : 'rounded-sm bg-selected'
        )}
      />
      {children}
    </TabsPrimitive.List>
  )
}

function TabsTrigger({ className, ...props }: TabsPrimitive.Tab.Props) {
  return (
    <TabsPrimitive.Tab
      data-slot="tabs-trigger"
      className={cn(
        "inline-flex shrink-0 items-center justify-center gap-1.5 text-sm font-medium whitespace-nowrap text-muted-foreground press outline-none select-none group-data-[variant=segmented]/tabs-list:h-7 group-data-[variant=segmented]/tabs-list:rounded-sm group-data-[variant=segmented]/tabs-list:px-3 group-data-[variant=underline]/tabs-list:h-9 group-data-[variant=underline]/tabs-list:rounded-md group-data-[variant=underline]/tabs-list:px-2.5 hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset disabled:pointer-events-none disabled:opacity-50 data-active:marker-anchor data-active:text-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
        className
      )}
      {...props}
    />
  )
}

// A number after the label of a tab.
function TabsCount({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="tabs-count"
      className={cn('text-xs text-muted-foreground tabular-nums', className)}
      {...props}
    />
  )
}

// Slides in from the side of the new tab.
function TabsContent({ className, ...props }: TabsPrimitive.Panel.Props) {
  return (
    <TabsPrimitive.Panel
      data-slot="tabs-content"
      className={cn(
        'flex-1 outline-none data-[activation-direction=left]:animate-swap data-[activation-direction=left]:[--swap-from:-18px] data-[activation-direction=right]:animate-swap data-[activation-direction=right]:[--swap-from:18px]',
        className
      )}
      {...props}
    />
  )
}

export { Tabs, TabsList, TabsTrigger, TabsCount, TabsContent }
