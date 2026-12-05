import { cn } from "cn"
import { Collapsible as CollapsiblePrimitive } from "@base-ui/react/collapsible"

function Collapsible({ ...props }: CollapsiblePrimitive.Root.Props) {
  return <CollapsiblePrimitive.Root data-slot="collapsible" {...props} />
}

function CollapsibleTrigger({ ...props }: CollapsiblePrimitive.Trigger.Props) {
  return (
    <CollapsiblePrimitive.Trigger data-slot="collapsible-trigger" {...props} />
  )
}

function CollapsibleContent({
  className,
  animateOnMount = false,
  ...props
}: CollapsiblePrimitive.Panel.Props & { animateOnMount?: boolean }) {
  return (
    <CollapsiblePrimitive.Panel
      data-slot="collapsible-content"
      className={cn(
        "transition-[height,opacity] duration-300 ease-smooth data-ending-style:h-0 data-ending-style:overflow-clip data-ending-style:opacity-0 data-starting-style:h-0 data-starting-style:overflow-clip data-starting-style:opacity-0",
        animateOnMount
          ? "h-auto [interpolate-size:allow-keywords] starting:h-0 starting:overflow-clip starting:opacity-0"
          : "h-(--collapsible-panel-height)",
        className
      )}
      {...props}
    />
  )
}

export { Collapsible, CollapsibleTrigger, CollapsibleContent }
