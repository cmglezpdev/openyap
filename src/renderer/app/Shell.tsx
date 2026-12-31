import { useCallback, useEffect, useEffectEvent, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  AudioLines,
  BookA,
  ChartColumn,
  History,
  Info,
  KeyRound,
  Settings,
  WandSparkles,
} from 'lucide-react'
import type { AppEventPayload } from '@shared/app-ipc'
import { PageActionsSlot } from '@/components/page'
import {
  Sidebar,
  SidebarContent,
  SidebarEdge,
  SidebarFooter,
  SidebarGroup,
  SidebarInset,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarNav,
  SidebarProvider,
  SidebarTrigger,
} from '@/components/ui/sidebar'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { SettingsCrumb } from '@/components/ui/about'
import { Kbd } from '@/components/ui/kbd'
import { useSettings } from '@/settings/settings-context'
import { toast } from 'sonner'
import { UpdateButton } from '@/updates/UpdateButton'
import { shouldCloseSidebarPeek } from '@/updates/update-view'

type AppPage = AppEventPayload<'navigate'>

const pages = {
  history: {
    label: 'History',
    description: 'Your dictations, newest first.',
    Icon: History,
  },
  analytics: {
    label: 'Analytics',
    description: 'Words, time and cost of the requests from this Mac.',
    Icon: ChartColumn,
  },
  dictionary: {
    label: 'Dictionary',
    description: 'Names and words that the cleanup model must spell correctly.',
    Icon: BookA,
  },
  speech: {
    label: 'Speech to text',
    description: 'The model that turns your voice into text.',
    Icon: AudioLines,
  },
  cleanup: {
    label: 'Cleanup',
    description: 'The model and the prompt that edit your dictation.',
    Icon: WandSparkles,
  },
  keys: {
    label: 'API keys',
    description: 'Named keys for the providers you use. They stay on this Mac.',
    Icon: KeyRound,
  },
  about: {
    label: 'About',
    description: 'What OpenYap is and who makes it.',
    Icon: Info,
  },
  settings: {
    label: 'Settings',
    description: 'Appearance, hotkeys, microphone, sound and projects.',
    Icon: Settings,
  },
} satisfies Record<AppPage, unknown>

const groups: { label: string; pages: AppPage[] }[] = [
  { label: 'Workspace', pages: ['history', 'analytics', 'dictionary'] },
  { label: 'Models', pages: ['speech', 'cleanup', 'keys'] },
]

const mac = document.documentElement.dataset.platform === 'darwin'

function PageLink({
  value,
  active,
  shortcut,
}: {
  value: AppPage
  active: boolean
  shortcut?: string
}) {
  const { label, Icon } = pages[value]

  const link = (
    <SidebarMenuButton
      render={<a href={`#${value}`} />}
      aria-current={active ? 'page' : undefined}
      isActive={active}
    >
      <Icon
        key={String(active)}
        className={`tab-icon ${value} ${active ? 'play' : ''}`}
        aria-hidden="true"
      />
      <span>{label}</span>
    </SidebarMenuButton>
  )

  return (
    <SidebarMenuItem>
      {shortcut ? (
        <Tooltip>
          <TooltipTrigger delay={500} render={link} />
          <TooltipContent side="right">
            {label} <Kbd>{shortcut}</Kbd>
          </TooltipContent>
        </Tooltip>
      ) : (
        link
      )}
    </SidebarMenuItem>
  )
}

export function Shell({ page, children }: { page: AppPage | null; children: ReactNode }) {
  const { save } = useSettings()
  const [open, setOpen] = useState(document.documentElement.dataset.sidebarOpen !== 'false')
  const [peek, setPeek] = useState(false)
  const [actions, setActions] = useState<HTMLElement | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const updateOpen = useRef(false)
  const pointerInside = useRef(false)
  const nav = useRef<HTMLElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const { label: title, description } = pages[page ?? 'history']

  const canClosePeek = useCallback(() => {
    return shouldCloseSidebarPeek({
      pointerInside: pointerInside.current,
      popoverOpen: updateOpen.current,
      focusVisible: Boolean(nav.current?.querySelector(':focus-visible')),
    })
  }, [])

  const later = useCallback(
    (value: boolean, delay: number) => {
      clearTimeout(timer.current)

      timer.current = setTimeout(() => {
        if (value || canClosePeek()) setPeek(value)
      }, delay)
    },
    [canClosePeek],
  )

  const updatePopoverChanged = useCallback(
    (value: boolean) => {
      updateOpen.current = value
      if (value) clearTimeout(timer.current)
      else if (canClosePeek()) later(false, 220)
    },
    [canClosePeek, later],
  )

  // A focused link must stay visible. A link that only a pointer clicked must not hold the peek open.
  function leave() {
    pointerInside.current = false
    if (canClosePeek()) later(false, 220)
  }

  function pin(value: boolean) {
    clearTimeout(timer.current)
    setPeek(false)
    setOpen(value)

    void save(
      () => window.openyapApp.saveSidebarOpen({ sidebarOpen: value }),
      'Could not save sidebar preference',
    ).then((reply) => {
      if (!reply.ok) toast.error(reply.error)
    })
  }

  const shortcut = useEffectEvent((event: KeyboardEvent) => {
    if (event.key === ',' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault()
      location.hash = 'settings'
    }

    if (event.key !== 'Escape') return

    clearTimeout(timer.current)
    setPeek(false)
    if (nav.current?.contains(document.activeElement)) trigger.current?.focus()
  })

  useEffect(() => {
    window.addEventListener('keydown', shortcut)

    return () => {
      clearTimeout(timer.current)
      window.removeEventListener('keydown', shortcut)
    }
  }, [])

  return (
    <TooltipProvider delay={260}>
      <SidebarProvider open={open} onOpenChange={pin} peek={peek}>
        <div className="window-drag" aria-hidden="true" />
        <Tooltip>
          <TooltipTrigger
            render={
              <SidebarTrigger
                ref={trigger}
                aria-label="Sidebar"
                aria-expanded={open}
                aria-controls="main-navigation"
              />
            }
          />
          <TooltipContent side="bottom" align="start">
            {open ? 'Hide sidebar' : 'Pin sidebar'} <Kbd>{mac ? '⌘B' : 'Ctrl+B'}</Kbd>
          </TooltipContent>
        </Tooltip>
        <SidebarEdge
          onPointerEnter={() => {
            pointerInside.current = true
            later(true, 60)
          }}
          onPointerLeave={leave}
        />
        <Sidebar
          onPointerEnter={() => {
            pointerInside.current = true
            clearTimeout(timer.current)
            if (!open) setPeek(true)
          }}
          onPointerLeave={leave}
          onFocusCapture={() => {
            clearTimeout(timer.current)
            if (!open) setPeek(true)
          }}
          onBlurCapture={(event) => {
            if (
              !pointerInside.current &&
              !updateOpen.current &&
              !event.currentTarget.contains(event.relatedTarget)
            )
              later(false, 0)
          }}
        >
          <SidebarNav ref={nav} aria-label="Main" id="main-navigation">
            <SidebarContent>
              {groups.map((group) => (
                <SidebarGroup key={group.label} label={group.label}>
                  <SidebarMenu>
                    {group.pages.map((value) => (
                      <PageLink key={value} value={value} active={page === value} />
                    ))}
                  </SidebarMenu>
                </SidebarGroup>
              ))}
            </SidebarContent>
            <SidebarFooter>
              <SidebarMenu className="flex-1">
                <PageLink
                  value="settings"
                  active={page === 'settings' || page === 'about'}
                  shortcut={mac ? '⌘,' : 'Ctrl+,'}
                />
              </SidebarMenu>
              <UpdateButton onOpenChange={updatePopoverChanged} />
            </SidebarFooter>
          </SidebarNav>
        </Sidebar>
        <SidebarInset>
          <header className="page-gutter flex min-h-18.5 shrink-0 items-start gap-4 px-(--gutter) pt-3.75 transition-[padding-left] duration-480 ease-spring group-data-[pinned=false]/sidebar-wrapper:pl-[max(--spacing(33.5),var(--gutter))] [html:not([data-platform=darwin])_&]:pr-37.5 [html:not([data-platform=darwin])_&]:group-data-[pinned=false]/sidebar-wrapper:pl-[max(--spacing(13),var(--gutter))]">
            <div key={title} className="min-w-0 flex-1 animate-title">
              {page === 'about' && <SettingsCrumb />}
              <h1 className="m-0 text-xl leading-6.5 font-semibold tracking-[-0.02em]">{title}</h1>
              <p className="mt-0.75 truncate text-sm leading-4.5 text-muted-foreground">
                {description}
              </p>
            </div>
            <div
              ref={setActions}
              className="flex min-h-8 shrink-0 items-center gap-2 pt-1 [-webkit-app-region:no-drag] empty:hidden"
            />
          </header>
          <div className="page-gutter flex min-h-0 flex-1 flex-col overflow-hidden">
            <PageActionsSlot value={actions}>{children}</PageActionsSlot>
          </div>
        </SidebarInset>
      </SidebarProvider>
    </TooltipProvider>
  )
}
