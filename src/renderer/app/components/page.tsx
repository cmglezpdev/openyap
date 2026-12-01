import { createContext, use, useEffect, useRef, useState } from 'react'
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

export function Page({ active, children }: { active: boolean; children: ReactNode }) {
  const scroller = useRef<HTMLDivElement>(null)

  return (
    <PageContext value={{ active, scroller }}>
      <div ref={scroller} hidden={!active} className="page-enter shell-page">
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
  const { scroller } = usePage()
  const bar = useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = useState(false)

  useEffect(() => {
    const element = scroller.current

    if (!element) return

    const update = () => {
      const top = bar.current?.getBoundingClientRect().top ?? Infinity

      setScrolled(element.scrollTop > 4 && top <= element.getBoundingClientRect().top + 1)
    }

    element.addEventListener('scroll', update, { passive: true })

    return () => element.removeEventListener('scroll', update)
  }, [scroller])

  return (
    <div
      ref={bar}
      data-scrolled={scrolled}
      className={cn(
        'sticky top-0 z-6 -mx-(--gutter) bg-card px-(--gutter) pt-1 pb-2.5 transition-shadow duration-200 data-[scrolled=true]:shadow-scrolled',
        className,
      )}
    >
      {children}
    </div>
  )
}
