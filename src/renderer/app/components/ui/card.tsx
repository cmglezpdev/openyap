import * as React from "react"
import { cva, type VariantProps } from "class-variance-authority"
import { cn } from "cn"

const cardVariants = cva(
  "group/card relative flex flex-col gap-(--card-spacing) overflow-hidden rounded-xl border bg-surface py-(--card-spacing) text-sm text-card-foreground transition-[translate,border-color,box-shadow,background-color] duration-300 ease-smooth [--card-spacing:--spacing(4)] has-data-[slot=card-footer]:pb-0 data-[size=flush]:[--card-spacing:0px] data-[size=sm]:[--card-spacing:--spacing(3.5)] data-[size=sm]:has-data-[slot=card-footer]:pb-0",
  {
    variants: {
      variant: {
        default: "border-border",
        raw: "border-raw/30 bg-raw-surface",
      },
      // Floats above the page, like a sample that stands for the whole feature.
      lifted: {
        true: "shadow-lift",
      },
      // Sits beside a Textarea of size pane, and is at least as tall.
      pane: {
        true: "min-h-33",
      },
      // Lifts inside a CardItem. The item, not the card, takes the hover, so the lift cannot flicker.
      interactive: {
        true: "group-focus-within/card-item:-translate-y-0.5 group-focus-within/card-item:shadow-lift group-hover/card-item:-translate-y-0.5 group-hover/card-item:shadow-lift group-has-data-popup-open/card-item:-translate-y-0.5 group-has-data-popup-open/card-item:shadow-lift motion-reduce:translate-y-0!",
      },
    },
    compoundVariants: [
      {
        variant: "default",
        interactive: true,
        className:
          "group-focus-within/card-item:border-input group-hover/card-item:border-input group-has-data-popup-open/card-item:border-input",
      },
    ],
    defaultVariants: {
      variant: "default",
    },
  }
)

// One card in a list of cards. Set leaving to collapse it before it goes.
function CardItem({
  className,
  leaving = false,
  ...props
}: React.ComponentProps<"li"> & { leaving?: boolean }) {
  return (
    <li
      data-slot="card-item"
      data-leaving={leaving}
      className={cn(
        "group/card-item grid grid-rows-[1fr] transition-[grid-template-rows,opacity,margin] duration-220 ease-smooth data-[leaving=true]:pointer-events-none data-[leaving=true]:mb-0 data-[leaving=true]:grid-rows-[0fr] data-[leaving=true]:opacity-0 *:data-[slot=card]:min-h-0",
        className
      )}
      {...props}
    />
  )
}

function Card({
  className,
  size = "default",
  variant = "default",
  interactive,
  lifted,
  pane,
  ...props
}: React.ComponentProps<"div"> &
  VariantProps<typeof cardVariants> & { size?: "default" | "sm" | "flush" }) {
  return (
    <div
      data-slot="card"
      data-size={size}
      data-variant={variant}
      className={cn(cardVariants({ variant, interactive, lifted, pane }), className)}
      {...props}
    />
  )
}

function CardHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-header"
      className={cn(
        "group/card-header @container/card-header grid auto-rows-min items-start gap-1 rounded-t-xl px-(--card-spacing) has-data-[slot=card-action]:grid-cols-[1fr_auto] has-data-[slot=card-description]:grid-rows-[auto_auto] [.border-b]:pb-(--card-spacing)",
        className
      )}
      {...props}
    />
  )
}

function CardTitle({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-title"
      className={cn(
        "text-base leading-snug font-medium group-data-[size=flush]/card:text-sm group-data-[size=sm]/card:text-sm",
        className
      )}
      {...props}
    />
  )
}

function CardDescription({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  )
}

function CardAction({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-action"
      className={cn(
        "col-start-2 row-span-2 row-start-1 self-start justify-self-end",
        className
      )}
      {...props}
    />
  )
}

function CardContent({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="card-content"
      className={cn("px-(--card-spacing)", className)}
      {...props}
    />
  )
}

function CardFooter({
  className,
  size = "default",
  ...props
}: React.ComponentProps<"div"> & { size?: "default" | "sm" }) {
  return (
    <div
      data-slot="card-footer"
      className={cn(
        "flex flex-wrap items-center gap-x-3.5 border-t",
        size === "default" && "min-h-10 gap-y-2 px-(--card-spacing) py-1.25",
        size === "sm" &&
          "min-h-8.5 px-3 text-xs whitespace-nowrap text-muted-foreground tabular-nums",
        className
      )}
      {...props}
    />
  )
}

export {
  Card,
  CardItem,
  CardHeader,
  CardFooter,
  CardTitle,
  CardAction,
  CardDescription,
  CardContent,
}
