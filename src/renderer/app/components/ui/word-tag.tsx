import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

// A word on the Dictionary board. It can be selected, edited in place, or dimmed by a search.
const wordTagVariants = cva(
  "group/word relative inline-flex h-8 max-w-full items-center gap-0.5 rounded-md border bg-foreground/4 pr-1 pl-3 text-sm outline-none select-none transition-colors duration-150 hover:border-input hover:bg-foreground/8 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
  {
    variants: {
      selected: {
        true: "border-primary bg-primary text-primary-foreground hover:border-primary hover:bg-primary/90",
      },
      editing: {
        true: "z-4 bg-popover pr-3 ring-1 ring-ring",
      },
      dimmed: {
        true: "opacity-36",
      },
    },
  }
)

function WordTag({
  className,
  selected,
  editing,
  dimmed,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof wordTagVariants>) {
  return (
    <div
      data-slot="word-tag"
      className={cn(wordTagVariants({ selected, editing, dimmed }), className)}
      {...props}
    />
  )
}

export { WordTag }
