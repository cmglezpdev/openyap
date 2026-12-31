import type { ComponentType, ReactNode, SVGAttributes } from 'react'
import { ArrowUpRight, ChevronRight } from 'lucide-react'
import icon from '@resources/icon.svg'
import { cn } from '@/lib/utils'
import { ItemGroup } from './item'

function AppIcon({ small = false }: { small?: boolean }) {
  return (
    <svg
      viewBox="100 100 824 824"
      aria-hidden="true"
      className={cn(
        'shrink-0 drop-shadow-[0_6px_14px_var(--shell-shadow)]',
        small ? 'size-9' : 'size-21',
      )}
    >
      <image href={icon} width="1024" height="1024" />
    </svg>
  )
}

export function AboutSettingsLink({ version }: { version: string }) {
  return (
    <a
      href="#about"
      className="flex items-center gap-6 px-3.5 py-3 text-sm leading-4.5 outline-none transition-colors hover:bg-foreground/4 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <AppIcon small />
      <span className="min-w-0 flex-1">
        <span className="block font-medium">About OpenYap</span>
        <span className="block text-xs leading-4.25 text-muted-foreground">{version}</span>
      </span>
      <ChevronRight aria-hidden="true" className="size-4 text-muted-foreground" />
    </a>
  )
}

export function SettingsCrumb() {
  return (
    <a
      href="#settings"
      className="-mt-0.5 mb-0.5 inline-flex items-center gap-0.5 rounded-sm text-xs text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring [-webkit-app-region:no-drag]"
    >
      Settings <ChevronRight aria-hidden="true" className="size-3" />
    </a>
  )
}

export function AboutContent({ children }: { children: ReactNode }) {
  return <div className="mx-auto max-w-110 pt-1.5">{children}</div>
}

export function AboutHero({
  version,
  status,
  current,
  action,
  reason,
}: {
  version: string
  status: string
  current: boolean
  action: ReactNode
  reason?: string
}) {
  return (
    <section aria-label="About OpenYap" className="grid justify-items-center text-center">
      <AppIcon />
      <h2 className="mt-3.5 text-[22px] font-semibold tracking-[-0.02em]">OpenYap</h2>
      <p className="mt-0.5 text-sm text-muted-foreground tabular-nums">{version}</p>
      <p className="mt-2.5 text-sm">An open source dictation app for macOS.</p>
      <div className="mt-3 flex flex-wrap items-center justify-center gap-2.5">
        <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
          {current && <span aria-hidden="true" className="size-1.5 rounded-full bg-success" />}
          {status}
        </span>
        {action}
      </div>
      {reason && <p className="mt-2 text-xs text-muted-foreground">{reason}</p>}
    </section>
  )
}

export function AboutGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-5 [&:nth-of-type(2)]:mt-6.5">
      <h2 className="mb-2 text-sm font-semibold">{title}</h2>
      <ItemGroup>{children}</ItemGroup>
    </section>
  )
}

type BrandIconProps = SVGAttributes<SVGSVGElement>

const outline = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 2,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

export function GitHubIcon(props: BrandIconProps) {
  return (
    <svg {...outline} {...props}>
      <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
      <path d="M9 18c-4.51 2-5-2-7-2" />
    </svg>
  )
}

export function LinkedInIcon(props: BrandIconProps) {
  return (
    <svg {...outline} {...props}>
      <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
      <rect width="4" height="12" x="2" y="9" />
      <circle cx="4" cy="4" r="2" />
    </svg>
  )
}

export function XIcon(props: BrandIconProps) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" {...props}>
      <path d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.47 21H2.4l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.17h1.7L7.4 4.73H5.58l11.09 14.44Z" />
    </svg>
  )
}

export function AboutLinkRow({
  label,
  Icon,
  onClick,
}: {
  label: string
  Icon: ComponentType<SVGAttributes<SVGSVGElement>>
  onClick(): void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex h-10 w-full items-center gap-2.75 px-3.5 text-left text-sm outline-none transition-colors not-first:border-t hover:bg-foreground/4 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
    >
      <Icon aria-hidden="true" className="size-4 text-muted-foreground" />
      <span className="flex-1 font-medium">{label}</span>
      <ArrowUpRight aria-hidden="true" className="size-3.5 text-muted-foreground/70" />
    </button>
  )
}

export function AboutFooter({ onLicense }: { onLicense(): void }) {
  return (
    <footer className="mt-6 text-center text-xs leading-4.5 text-muted-foreground">
      <p>© {new Date().getFullYear()} Carlos Manuel Gonzalez Peña</p>
      <button
        type="button"
        onClick={onLicense}
        className="rounded-sm underline decoration-input underline-offset-2 outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
      >
        MIT License
      </button>
    </footer>
  )
}
