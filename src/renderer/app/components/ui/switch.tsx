import { Switch as SwitchPrimitive } from '@base-ui/react/switch'
import { cn } from 'cn'

function Switch({ className, ...props }: SwitchPrimitive.Root.Props) {
  return (
    <SwitchPrimitive.Root
      data-slot="switch"
      className={cn(
        'peer group/switch relative inline-flex h-4.5 w-8 shrink-0 rounded-full bg-input transition-[background-color,box-shadow] duration-160 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 data-checked:bg-primary data-disabled:opacity-50',
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        data-slot="switch-thumb"
        className="pointer-events-none absolute top-0.5 left-0.5 size-3.5 rounded-full bg-foreground transition-[translate,width,background-color] duration-[420ms,200ms,160ms] ease-spring group-not-data-disabled/switch:group-active/switch:w-4.25 data-checked:translate-x-3.5 data-checked:bg-primary-foreground group-not-data-disabled/switch:group-active/switch:data-checked:translate-x-2.75"
      />
    </SwitchPrimitive.Root>
  )
}

export { Switch }
