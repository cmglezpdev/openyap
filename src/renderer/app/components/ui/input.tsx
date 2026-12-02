import * as React from "react"
import { Input as InputPrimitive } from "@base-ui/react/input"
import { cn } from "cn"

// inline takes the place of a line of text, to edit it. board and chip are the Dictionary field and its words.
function Input({
  className,
  type,
  variant = "default",
  ...props
}: React.ComponentProps<"input"> & { variant?: "default" | "inline" | "board" | "chip" }) {
  return (
    <InputPrimitive
      type={type}
      data-slot="input"
      className={cn(
        "h-8 w-full min-w-0 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none file:inline-flex file:h-6 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:cursor-not-allowed disabled:bg-input/50 disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:bg-input/30 dark:disabled:bg-input/80 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40",
        variant === "board" && "h-12 border-0 rounded-none p-0 text-[15px] focus-visible:ring-0 dark:bg-transparent",
        variant === "chip" && "h-auto w-auto field-sizing-content border-0 rounded-none p-0 [font:inherit] focus-visible:ring-0 dark:bg-transparent",
        variant === "inline" && "h-6.5 rounded-md px-1.5",
        className
      )}
      {...props}
    />
  )
}

export { Input }
