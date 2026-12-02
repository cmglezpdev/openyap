import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { BookA, ChartColumn, History, Settings, WandSparkles } from 'lucide-react'
import type { AppEventPayload } from '@shared/app-ipc'
import {
  Sidebar,
  SidebarContent,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { Kbd } from '@/components/ui/kbd'
import { Toaster } from '@/components/ui/sonner'
import { toast } from 'sonner'

const tabs = [
  {
    value: 'history',
    label: 'History',
    description: 'Your dictations, newest first.',
    Icon: History,
  },
  {
    value: 'analytics',
    label: 'Analytics',
    description: 'Provider requests recorded on this Mac. Costs come from the provider, in USD.',
    Icon: ChartColumn,
  },
  {
    value: 'dictionary',
    label: 'Dictionary',
    description: 'Names and words that the cleanup model must spell correctly.',
    Icon: BookA,
  },
  {
    value: 'prompt',
    label: 'Prompt',
    description: 'Tell the cleanup model how to edit your dictation.',
    Icon: WandSparkles,
  },
  {
    value: 'settings',
    label: 'Settings',
    description: 'Appearance, models, hotkeys, and sounds.',
    Icon: Settings,
  },
] as const

export function Shell({
  page,
  children,
}: {
  page: AppEventPayload<'navigate'> | null
  children: ReactNode
}) {
  const [open, setOpen] = useState(document.documentElement.dataset.sidebarOpen !== 'false')
  const [peek, setPeek] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const nav = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  const activeIndex = Math.max(
    0,
    tabs.findIndex((tab) => tab.value === page),
  )

  const { label: title, description } = tabs[activeIndex] ?? tabs[0]

  function later(value: boolean, delay: number) {
    clearTimeout(timer.current)
    timer.current = setTimeout(() => setPeek(value), delay)
  }

  // A focused link must stay visible. A link that only a pointer clicked must not hold the peek open.
  function leave() {
    if (!nav.current?.querySelector(':focus-visible')) later(false, 220)
  }

  function pin(value: boolean) {
    clearTimeout(timer.current)
    setPeek(false)
    setOpen(value)

    void window.openyapApp
      .saveSidebarOpen({ sidebarOpen: value })
      .then((reply) => {
        if (!reply.ok) toast.error(reply.error)
      })
      .catch(() => toast.error('Could not save sidebar preference'))
  }

  useEffect(() => {
    function escape(event: KeyboardEvent) {
      if (event.key !== 'Escape') return

      clearTimeout(timer.current)
      setPeek(false)
      if (nav.current?.contains(document.activeElement)) trigger.current?.focus()
    }

    window.addEventListener('keydown', escape)

    return () => {
      clearTimeout(timer.current)
      window.removeEventListener('keydown', escape)
    }
  }, [])

  return (
    <TooltipProvider delay={260}>
      <SidebarProvider
        open={open}
        onOpenChange={pin}
        className="shell"
        data-pinned={open}
        data-peek={!open && peek}
      >
        <div className="window-drag" aria-hidden="true" />
        <Tooltip>
          <TooltipTrigger
            render={
              <SidebarTrigger
                ref={trigger}
                className="shell-toggle"
                aria-label="Sidebar"
                aria-expanded={open}
                aria-controls="main-navigation"
              />
            }
          />
          <TooltipContent side="bottom" align="start">
            {open ? 'Hide sidebar' : 'Pin sidebar'}{' '}
            <Kbd>{document.documentElement.dataset.platform === 'darwin' ? '⌘B' : 'Ctrl+B'}</Kbd>
          </TooltipContent>
        </Tooltip>
        <div
          className="sidebar-edge"
          data-testid="sidebar-edge"
          onPointerEnter={() => later(true, 60)}
          onPointerLeave={leave}
        />
        <Sidebar
          variant="inset"
          collapsible="offcanvas"
          className="shell-sidebar"
          onPointerEnter={() => {
            clearTimeout(timer.current)
            if (!open) setPeek(true)
          }}
          onPointerLeave={leave}
          onFocusCapture={() => {
            clearTimeout(timer.current)
            if (!open) setPeek(true)
          }}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) later(false, 0)
          }}
        >
          <SidebarContent>
            <nav ref={nav} aria-label="Main" id="main-navigation" className="shell-navigation">
              <span
                aria-hidden="true"
                className="nav-marker"
                style={{ transform: `translateY(${activeIndex * 40}px)` }}
              />
              <SidebarMenu>
                {tabs.map(({ value, label, Icon }) => (
                  <SidebarMenuItem key={value}>
                    <SidebarMenuButton
                      render={<a href={`#${value}`} />}
                      aria-current={page === value ? 'page' : undefined}
                      isActive={page === value}
                      className="shell-tab"
                    >
                      <Icon
                        key={`${value}-${page === value}`}
                        className={`tab-icon ${value} ${page === value ? 'play' : ''}`}
                        aria-hidden="true"
                      />
                      <span>{label}</span>
                    </SidebarMenuButton>
                  </SidebarMenuItem>
                ))}
              </SidebarMenu>
            </nav>
          </SidebarContent>
        </Sidebar>
        <SidebarInset className="shell-card">
          <header className="shell-header">
            <h1>{title}</h1>
            <p>{description}</p>
          </header>
          <div className="shell-pages">{children}</div>
        </SidebarInset>
        <Toaster />
      </SidebarProvider>
    </TooltipProvider>
  )
}
