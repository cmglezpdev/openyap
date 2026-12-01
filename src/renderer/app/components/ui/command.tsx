import * as React from 'react'
import { Command as CommandPrimitive, useCommandState } from 'cmdk'
import { cn } from 'cn'
import { CheckIcon, SearchIcon } from 'lucide-react'

const words = (text: string) =>
  text.trim().toLowerCase().split(/\s+/).filter(Boolean)

// Every word of the search must be in the value or in the keywords. The order stays.
function matches(value: string, search: string, keywords: string[] = []) {
  const text = [value, ...keywords].join(' ').toLowerCase()

  return words(search).every((word) => text.includes(word)) ? 1 : 0
}

function Command({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive>) {
  return (
    <CommandPrimitive
      data-slot="command"
      filter={matches}
      className={cn('flex min-h-0 flex-col outline-none', className)}
      {...props}
    />
  )
}

// Children go to the end of the search row.
function CommandInput({
  className,
  children,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Input>) {
  return (
    <div
      data-slot="command-search"
      className="flex h-9.5 shrink-0 items-center gap-2 border-b px-2.75"
    >
      <SearchIcon
        aria-hidden="true"
        className="size-4 shrink-0 text-muted-foreground"
      />
      <CommandPrimitive.Input
        data-slot="command-input"
        className={cn(
          'h-full min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground',
          className
        )}
        {...props}
      />
      {children}
    </div>
  )
}

function CommandList({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.List>) {
  return (
    <CommandPrimitive.List
      data-slot="command-list"
      className={cn(
        'max-h-70 min-h-0 scroll-py-1 overflow-x-hidden overflow-y-auto p-1 outline-none [scrollbar-color:var(--input)_transparent] [scrollbar-width:thin]',
        className
      )}
      {...props}
    />
  )
}

function CommandEmpty({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Empty>) {
  return (
    <CommandPrimitive.Empty
      data-slot="command-empty"
      className={cn(
        'px-3 py-5 text-center text-sm text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}

function CommandGroup({
  className,
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Group>) {
  return (
    <CommandPrimitive.Group
      data-slot="command-group"
      className={cn(
        '**:[[cmdk-group-heading]]:px-1.75 **:[[cmdk-group-heading]]:py-1 **:[[cmdk-group-heading]]:text-xs **:[[cmdk-group-heading]]:leading-4 **:[[cmdk-group-heading]]:text-muted-foreground',
        className
      )}
      {...props}
    />
  )
}

// With checked it shows a check at the end. indicator "box" shows a check box at the start, for lists
// where several items can be checked.
function CommandItem({
  className,
  children,
  checked,
  indicator = 'check',
  ...props
}: React.ComponentProps<typeof CommandPrimitive.Item> & {
  checked?: boolean
  indicator?: 'check' | 'box'
}) {
  return (
    <CommandPrimitive.Item
      data-slot="command-item"
      data-checked={checked || undefined}
      aria-checked={checked}
      className={cn(
        "group/command-item flex cursor-default items-center gap-2 rounded-md p-1.75 text-sm leading-4.5 outline-hidden select-none data-[disabled=true]:pointer-events-none data-[disabled=true]:opacity-50 data-[selected=true]:bg-accent data-[selected=true]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
        className
      )}
      {...props}
    >
      {checked !== undefined && indicator === 'box' && (
        <span className="grid size-4 shrink-0 place-items-center rounded-[4px] border border-input bg-input/30 transition-colors duration-160 group-data-checked/command-item:border-primary group-data-checked/command-item:bg-primary">
          <CheckIcon className="size-3 stroke-3 text-primary-foreground transition-[stroke-dashoffset] duration-240 ease-smooth [stroke-dasharray:24] [stroke-dashoffset:24] group-data-checked/command-item:[stroke-dashoffset:0]" />
        </span>
      )}
      {children}
      {checked !== undefined && indicator === 'check' && (
        <CheckIcon className="scale-40 opacity-0 transition-[scale,opacity] duration-[420ms,120ms] ease-pop group-data-checked/command-item:scale-100 group-data-checked/command-item:opacity-100" />
      )}
    </CommandPrimitive.Item>
  )
}

// Underlines the part of a text that a search found.
function SearchMatch({ text, search }: { text: string; search: string }) {
  const word = words(search).find((item) => text.toLowerCase().includes(item))

  if (!word) return text

  const at = text.toLowerCase().indexOf(word)

  return (
    <>
      {text.slice(0, at)}
      <mark className="bg-transparent text-inherit underline decoration-muted-foreground underline-offset-3">
        {text.slice(at, at + word.length)}
      </mark>
      {text.slice(at + word.length)}
    </>
  )
}

function CommandMatch({ children: text }: { children: string }) {
  const search = useCommandState((state) => state.search)

  return <SearchMatch text={text} search={search} />
}

export {
  Command,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandMatch,
  SearchMatch,
}
