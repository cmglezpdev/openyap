import { Toggle as TogglePrimitive } from "@base-ui/react/toggle"
import { cva, type VariantProps } from "class-variance-authority"
import { CheckIcon } from "lucide-react"
import { cn } from "cn"

const toggleVariants = cva(
  "group/toggle inline-flex items-center justify-center gap-1 rounded-lg text-sm font-medium whitespace-nowrap press outline-none hover:bg-muted hover:text-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 aria-pressed:bg-muted data-[state=on]:bg-muted dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
  {
    variants: {
      variant: {
        default: "bg-transparent",
        outline:
          "border border-border bg-transparent hover:bg-input/30 aria-pressed:border-ring aria-pressed:bg-accent",
        // One choice of a vertical list, with a ToggleCheck after its label.
        option:
          "rounded-md font-normal text-muted-foreground hover:bg-foreground/6 aria-pressed:bg-foreground/6 aria-pressed:text-foreground",
        segmented:
          "bg-transparent text-muted-foreground hover:bg-transparent aria-pressed:bg-transparent aria-pressed:text-foreground aria-pressed:marker-anchor aria-pressed:data-[tone=raw]:text-raw",
        filter:
          "bg-input/30 font-normal text-muted-foreground hover:bg-input/55 aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:hover:bg-primary/80",
        pill: "rounded-full bg-input/30 font-normal text-muted-foreground hover:bg-input/55 aria-pressed:bg-selected aria-pressed:text-foreground",
      },
      size: {
        default:
          "h-8 min-w-8 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        sm: "h-7 min-w-7 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        xs: "h-6 min-w-6 rounded-sm px-2 text-xs",
        tile: "h-auto min-h-28 flex-col items-stretch gap-2 p-1.5",
        lg: "h-9 min-w-9 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
      },
    },
    compoundVariants: [
      {
        variant: "segmented",
        size: "default",
        className: "h-7 min-w-7 rounded-sm",
      },
      { variant: "segmented", size: "sm", className: "h-6.5 rounded-sm text-xs" },
      {
        variant: "option",
        size: "default",
        className: "justify-between gap-2 px-2",
      },
      { variant: "filter", size: "sm", className: "gap-1.5 rounded-md px-2.25 text-xs" },
      { variant: "pill", size: "xs", className: "rounded-full px-2.25" },
    ],
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Toggle({
  className,
  variant = "default",
  size = "default",
  ...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
  return (
    <TogglePrimitive
      data-slot="toggle"
      className={cn(toggleVariants({ variant, size, className }))}
      {...props}
    />
  )
}

function ToggleCheck() {
  return (
    <CheckIcon
      aria-hidden="true"
      className="size-4 scale-40 opacity-0 transition-[scale,opacity] duration-[420ms,120ms] ease-pop group-aria-pressed/toggle:scale-100 group-aria-pressed/toggle:opacity-100"
    />
  )
}

export { Toggle, ToggleCheck, toggleVariants }
