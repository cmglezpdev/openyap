import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap press outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        dashed: "border-dashed border-border text-muted-foreground hover:border-input hover:bg-foreground/4 hover:text-foreground",
        "section-toggle": "text-muted-foreground hover:bg-muted/50 hover:text-foreground [&_svg]:transition-transform aria-expanded:[&_svg]:rotate-90",
        checklist: "w-full justify-start gap-2 text-left border-transparent px-2 text-muted-foreground hover:bg-selected aria-[current=step]:bg-selected aria-[current=step]:text-foreground",
        default: "bg-primary text-primary-foreground hover:bg-primary/80",
        outline:
          "border-border text-muted-foreground hover:bg-input/30 hover:text-foreground aria-expanded:bg-input/30 aria-expanded:text-foreground data-live:border-ring data-live:text-foreground",
        // An outline button whose label is its value, such as a date range.
        value:
          "border-border text-foreground hover:bg-input/30 aria-expanded:bg-input/30 [&_svg]:text-muted-foreground",
        "outline-destructive":
          "border-border text-muted-foreground hover:border-destructive/35 hover:bg-destructive/10 hover:text-destructive focus-visible:border-destructive/40 focus-visible:ring-destructive/20",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "text-muted-foreground hover:bg-muted/50 hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
        "sidebar-ghost":
          "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground aria-expanded:bg-sidebar-accent aria-expanded:text-foreground",
        destructive:
          "bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        "board-remove": "text-current opacity-50 hover:bg-foreground/10 hover:opacity-100 group-aria-selected/word:hover:bg-primary-foreground/15",
        // Opens a part of the page under it, such as more filters.
        expander: "text-foreground hover:text-foreground/80",
        link: "text-primary underline-offset-4 hover:underline",
        // A link, and a menu, inside a line of text.
        text: "font-normal text-muted-foreground underline decoration-current/35 underline-offset-3 hover:text-foreground",
        "text-menu": "font-normal text-muted-foreground hover:text-foreground aria-expanded:text-foreground",
      },
      size: {
        default:
          "h-8 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 rounded-[min(var(--radius-md),12px)] px-2.5 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8",
        "icon-xs":
          "size-6 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-2xs": "size-5 rounded-sm [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9",
        inline: "h-auto gap-1 rounded-sm p-0 text-xs [&_svg:not([class*='size-'])]:size-3",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
