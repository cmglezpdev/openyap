import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const alertVariants = cva(
  "group/alert relative grid w-full gap-0.5 rounded-lg border px-2.5 py-2 text-left text-sm has-data-[slot=alert-action]:grid-cols-[1fr_auto] has-data-[slot=alert-action]:items-center has-data-[slot=alert-action]:gap-x-4 has-[>svg]:grid-cols-[auto_1fr] has-[>svg]:gap-x-2 *:[svg]:row-span-2 *:[svg]:translate-y-0.5 *:[svg]:text-current *:[svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default: "bg-surface text-card-foreground",
        destructive:
          "bg-surface text-destructive *:data-[slot=alert-description]:text-destructive/90 *:[svg]:text-current",
      },
      size: {
        default: "",
        inline:
          "rounded-none border-0 bg-transparent p-0 text-xs *:data-[slot=alert-description]:text-xs *:[svg:not([class*='size-'])]:size-3.5",
        // One line inside a card.
        sm: "flex min-h-8 items-center gap-1.5 rounded-[7px] border-0 bg-foreground/6 py-1 pr-1 pl-2 text-xs has-data-[slot=alert-action]:gap-x-1.5 has-[>svg]:gap-x-1.5 *:data-[slot=alert-description]:flex-1 *:data-[slot=alert-description]:text-xs *:data-[slot=alert-description]:text-current *:[svg]:translate-y-0 *:[svg:not([class*='size-'])]:size-3.25",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Alert({
  className,
  variant,
  size,
  ...props
}: React.ComponentProps<"div"> & VariantProps<typeof alertVariants>) {
  return (
    <div
      data-slot="alert"
      role="alert"
      className={cn(alertVariants({ variant, size }), className)}
      {...props}
    />
  )
}

function AlertTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-title"
      className={cn(
        "font-medium group-has-[>svg]/alert:col-start-2 [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

function AlertDescription({
  className,
  ...props
}: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-description"
      className={cn(
        "text-sm text-pretty wrap-anywhere text-muted-foreground [&_a]:underline [&_a]:underline-offset-3 [&_a]:hover:text-foreground [&_p:not(:last-child)]:mb-4",
        className
      )}
      {...props}
    />
  )
}

function AlertAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="alert-action"
      className={cn("col-start-2 row-span-2 row-start-1 self-center", className)}
      {...props}
    />
  )
}

export { Alert, AlertTitle, AlertDescription, AlertAction }
