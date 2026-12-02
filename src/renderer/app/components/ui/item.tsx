import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { cva, type VariantProps } from 'class-variance-authority'
import { cn } from 'cn'

// Rows with media, text and actions in one bordered box.
function ItemGroup({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-group"
      className={cn('overflow-clip rounded-xl border bg-surface', className)}
      {...props}
    />
  )
}

const itemVariants = cva(
  'group/item relative flex min-h-13 w-full items-center gap-3 px-3.5 py-2.5 text-left text-sm leading-4.5 transition-colors duration-160 outline-none not-first:border-t focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:ring-inset data-[selected]:bg-selected',
  {
    variants: {
      interactive: {
        true: 'hover:bg-foreground/3 data-[selected]:hover:bg-selected',
      },
    },
  }
)

function Item({
  className,
  interactive,
  selected = false,
  render,
  ...props
}: useRender.ComponentProps<'div'> &
  VariantProps<typeof itemVariants> & { selected?: boolean }) {
  return useRender({
    defaultTagName: 'div',
    props: mergeProps<'div'>(
      {
        className: cn(itemVariants({ interactive }), className),
      },
      props
    ),
    render,
    state: {
      slot: 'item',
      selected,
    },
  })
}

const itemMediaVariants = cva(
  'grid shrink-0 place-items-center rounded-[8px] bg-foreground/6 text-foreground [&_svg]:pointer-events-none',
  {
    variants: {
      size: {
        default: "size-8 [&_svg:not([class*='size-'])]:size-4",
        lg: 'size-11 rounded-lg [&_svg]:size-5.5',
      },
    },
    defaultVariants: {
      size: 'default',
    },
  }
)

function ItemMedia({
  className,
  size,
  ...props
}: React.ComponentProps<'div'> & VariantProps<typeof itemMediaVariants>) {
  return (
    <div
      data-slot="item-media"
      className={cn(itemMediaVariants({ size }), className)}
      {...props}
    />
  )
}

function ItemContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-content"
      className={cn('min-w-0 flex-1', className)}
      {...props}
    />
  )
}

function ItemTitle({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-title"
      className={cn('flex min-w-0 items-center gap-2 font-medium', className)}
      {...props}
    />
  )
}

function ItemDescription({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-description"
      className={cn('text-xs leading-4 text-muted-foreground', className)}
      {...props}
    />
  )
}

function ItemActions({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="item-actions"
      className={cn('flex shrink-0 items-center gap-2', className)}
      {...props}
    />
  )
}

export {
  Item,
  ItemMedia,
  ItemContent,
  ItemActions,
  ItemGroup,
  ItemTitle,
  ItemDescription,
}
