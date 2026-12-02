import * as React from 'react'
import { mergeProps } from '@base-ui/react/merge-props'
import { useRender } from '@base-ui/react/use-render'
import { PanelLeftIcon } from 'lucide-react'
import { cn } from 'cn'
import { Button } from '@/components/ui/button'

type SidebarContextProps = {
  open: boolean
  toggleSidebar: () => void
}

const SidebarContext = React.createContext<SidebarContextProps | null>(null)

function useSidebar() {
  const context = React.useContext(SidebarContext)
  if (!context) throw new Error('useSidebar must be used within a SidebarProvider.')
  return context
}

function SidebarProvider({
  defaultOpen = true,
  open: openProp,
  onOpenChange,
  peek = false,
  className,
  children,
  ...props
}: React.ComponentProps<'div'> & {
  defaultOpen?: boolean
  open?: boolean
  onOpenChange?: (open: boolean) => void
  peek?: boolean
}) {
  const [internalOpen, setInternalOpen] = React.useState(defaultOpen)
  const open = openProp ?? internalOpen
  const toggleSidebar = React.useCallback(() => {
    if (onOpenChange) onOpenChange(!open)
    else setInternalOpen(!open)
  }, [onOpenChange, open])

  React.useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() === 'b' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        toggleSidebar()
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [toggleSidebar])

  const context = React.useMemo(() => ({ open, toggleSidebar }), [open, toggleSidebar])

  return (
    <SidebarContext.Provider value={context}>
      <div
        data-slot="sidebar-wrapper"
        data-pinned={open}
        data-peek={!open && peek}
        data-mode={open ? 'pinned' : peek ? 'peek' : 'hidden'}
        className={cn(
          'group/sidebar-wrapper relative flex h-screen min-h-0 w-full [background:var(--window-texture),var(--window-background)]',
          className,
        )}
        {...props}
      >
        {children}
      </div>
    </SidebarContext.Provider>
  )
}

function Sidebar({ className, children, ...props }: React.ComponentProps<'div'>) {
  const { open } = useSidebar()
  return (
    <div data-slot="sidebar" data-state={open ? 'expanded' : 'collapsed'}>
      <div
        data-slot="sidebar-container"
        className={cn(
          'absolute top-16 bottom-2 left-2 z-1 w-43 origin-[left_20%] rounded-xl p-1 text-sidebar-foreground [transition:opacity_180ms_var(--out),scale_480ms_var(--spring-soft),background_180ms_var(--out),box-shadow_180ms_var(--out)]',
          'group-data-[mode=hidden]/sidebar-wrapper:pointer-events-none group-data-[mode=hidden]/sidebar-wrapper:opacity-0 group-data-[mode=hidden]/sidebar-wrapper:[transition:opacity_140ms_var(--out),scale_200ms_var(--out)]',
          'group-data-[mode=peek]/sidebar-wrapper:bottom-4.5 group-data-[mode=peek]/sidebar-wrapper:z-10 group-data-[mode=peek]/sidebar-wrapper:animate-peek group-data-[mode=peek]/sidebar-wrapper:bg-popover group-data-[mode=peek]/sidebar-wrapper:shadow-floating',
          className,
        )}
        {...props}
      >
        <div data-slot="sidebar-inner" data-sidebar="sidebar" className="flex size-full flex-col">
          {children}
        </div>
      </div>
    </div>
  )
}

function SidebarContent({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-content"
      data-sidebar="content"
      className={cn('no-scrollbar flex min-h-0 flex-1 flex-col overflow-auto', className)}
      {...props}
    />
  )
}

function SidebarTrigger({ className, onClick, ...props }: React.ComponentProps<typeof Button>) {
  const { toggleSidebar } = useSidebar()
  return (
    <Button
      data-slot="sidebar-trigger"
      data-sidebar="trigger"
      variant="ghost"
      size="icon-sm"
      className={cn(
        'absolute top-5.5 left-24.5 z-12 [html:not([data-platform=darwin])_&]:left-4',
        className,
      )}
      onClick={(event) => {
        onClick?.(event)
        toggleSidebar()
      }}
      {...props}
    >
      <PanelLeftIcon />
      <span className="sr-only">Toggle Sidebar</span>
    </Button>
  )
}

function SidebarInset({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-inset"
      className={cn(
        'shell-card absolute inset-2 left-47 z-2 flex min-w-0 flex-col overflow-hidden rounded-xl bg-card shadow-window transition-[left] duration-480 ease-spring group-data-[pinned=false]/sidebar-wrapper:left-2',
        className,
      )}
      {...props}
    />
  )
}

function SidebarMenu({ className, ...props }: React.ComponentProps<'ul'>) {
  return (
    <ul
      data-slot="sidebar-menu"
      data-sidebar="menu"
      className={cn('flex w-full min-w-0 flex-col', className)}
      {...props}
    />
  )
}

function SidebarMenuItem({ className, ...props }: React.ComponentProps<'li'>) {
  return (
    <li
      data-slot="sidebar-menu-item"
      data-sidebar="menu-item"
      className={cn('relative', className)}
      {...props}
    />
  )
}

function SidebarMenuButton({
  render,
  isActive = false,
  className,
  ...props
}: useRender.ComponentProps<'button'> &
  React.ComponentProps<'button'> & { isActive?: boolean }) {
  return useRender({
    defaultTagName: 'button',
    props: mergeProps<'button'>(
      {
        className: cn(
          'press relative mb-1 flex h-9 w-full items-center gap-3.5 overflow-hidden rounded-lg px-2.25 py-0 text-left text-[14px] whitespace-nowrap text-muted-foreground ring-sidebar-ring outline-hidden hover:bg-sidebar-accent hover:text-foreground focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50 aria-disabled:pointer-events-none aria-disabled:opacity-50 data-active:text-foreground [&_svg]:size-4.5 [&_svg]:shrink-0 [&_svg]:overflow-visible [&_svg]:stroke-[1.75] [&>span:last-child]:truncate',
          className,
        ),
      },
      props,
    ),
    render,
    state: { slot: 'sidebar-menu-button', sidebar: 'menu-button', active: isActive },
  })
}

function SidebarEdge({ className, ...props }: React.ComponentProps<'div'>) {
  return (
    <div
      data-slot="sidebar-edge"
      data-testid="sidebar-edge"
      className={cn(
        'absolute top-16 bottom-0 left-0 z-9 hidden w-3.5 group-data-[pinned=false]/sidebar-wrapper:block after:absolute after:top-[calc(50%-46px)] after:left-0.5 after:h-11 after:w-0.75 after:rounded-full after:bg-(--edge-hint) after:transition-opacity after:duration-160 group-data-[peek=true]/sidebar-wrapper:after:opacity-0',
        className,
      )}
      {...props}
    />
  )
}

function SidebarMarker({ className, ...props }: React.ComponentProps<'span'>) {
  return (
    <span
      data-slot="sidebar-marker"
      aria-hidden="true"
      className={cn(
        'nav-marker absolute inset-x-0 top-0 h-9 rounded-lg bg-selected shadow-[inset_0_1px_0_var(--border)] transition-[transform,height] duration-300 ease-smooth motion-reduce:transition-none',
        className,
      )}
      {...props}
    />
  )
}

export {
  Sidebar,
  SidebarContent,
  SidebarEdge,
  SidebarInset,
  SidebarMarker,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
  useSidebar,
}
