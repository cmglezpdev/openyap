import { createContext, use, useRef } from 'react'
import type { ReactNode, RefObject } from 'react'
import { createPortal } from 'react-dom'
import { cn } from '@/lib/utils'

type PageContextValue = {
  /** Pages stay mounted while hidden. */
  active: boolean
  /** The element that scrolls the page. */
  scroller: RefObject<HTMLDivElement | null>
}

const PageContext = createContext<PageContextValue | null>(null)

/** The place in the header where the active page puts its actions. */
export const PageActionsSlot = createContext<HTMLElement | null>(null)

export function usePage(): PageContextValue {
  const value = use(PageContext)

  if (!value) throw new Error('usePage must be used within a Page.')

  return value
}

export function Page({
  active,
  sizeContainer = false,
  children,
}: {
  active: boolean
  sizeContainer?: boolean
  children: ReactNode
}) {
  const scroller = useRef<HTMLDivElement>(null)

  return (
    <PageContext value={{ active, scroller }}>
      <div
        ref={scroller}
        hidden={!active}
        className={cn('page-enter shell-page', sizeContainer && '[container-type:size]')}
      >
        <div className="px-(--gutter) pt-1 pb-8">
          <main className="@container/page min-w-0">{children}</main>
        </div>
      </div>
    </PageContext>
  )
}

/** Shows its children at the right of the page title while the page is active. */
export function PageActions({ children }: { children: ReactNode }) {
  const slot = use(PageActionsSlot)

  return usePage().active && slot ? createPortal(children, slot) : null
}

/** A toolbar that sticks to the top of the page, with a shadow while the page scrolls under it. */
export function StickyBar({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className="sticky top-0 z-6 -mx-(--gutter) [container-type:scroll-state]">
      <div
        data-slot="sticky-bar"
        className={cn(
          'bg-card px-(--gutter) pt-1 pb-2.5 transition-shadow duration-200 [@container_scroll-state(stuck:top)]:shadow-scrolled',
          className,
        )}
      >
        {children}
      </div>
    </div>
  )
}
