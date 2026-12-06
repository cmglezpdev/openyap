import { useRef, type CSSProperties, type ReactNode } from 'react'
import { cn } from 'cn'
import type { Settings } from '@shared/settings'
import { CheckIcon } from 'lucide-react'
import { Button } from './button'
import { RadioGroupOption } from './radio-group'
import { InputGroup, InputGroupAddon, InputGroupInput } from './input-group'

export function SettingsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="max-w-190">
      <h2 className="mb-3.5 text-[14px] leading-5 font-semibold tracking-[-0.01em]">{title}</h2>
      {children}
    </section>
  )
}

export function SettingsRow({
  title,
  description,
  control,
  saved,
  children,
}: {
  title: string
  description?: string
  control: ReactNode
  saved?: ReactNode
  children?: ReactNode
}) {
  return (
    <div
      role="group"
      aria-label={title}
      className="px-3.5 py-3 text-sm leading-4.5 not-first:border-t"
    >
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2.5">
        <div className="min-w-0 flex-[1_1_120px]">
          <div className="flex items-center gap-2 font-medium">
            {title}
            {saved}
          </div>
          {description && (
            <p className="text-xs leading-4.25 text-muted-foreground">{description}</p>
          )}
        </div>
        <div className="flex items-center gap-1">{control}</div>
      </div>
      {children && <div className="pt-2 text-xs text-muted-foreground">{children}</div>}
    </div>
  )
}

export function Saved({ visible }: { visible: boolean }) {
  return (
    <span
      role="status"
      className={cn(
        'inline-flex items-center gap-1 text-xs font-normal text-muted-foreground transition-opacity duration-200',
        visible ? 'animate-popup opacity-100' : 'opacity-0',
      )}
    >
      {visible && (
        <>
          <CheckIcon className="size-3" />
          Saved
        </>
      )}
    </span>
  )
}

export function ThemeOption(props: React.ComponentProps<typeof RadioGroupOption>) {
  return (
    <RadioGroupOption
      {...props}
      className="group/theme block w-27 rounded-lg text-center outline-none press focus-visible:ring-3 focus-visible:ring-ring/50"
    />
  )
}

// The ring that glides to the chosen ThemeOption. One step is an option's width plus the gap.
export function ThemeIndicator({ at }: { at: number }) {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute top-0 left-0 h-20.25 w-27 rounded-[9px] ring-2 ring-primary ring-offset-2 ring-offset-card transition-transform duration-300 ease-smooth"
      style={{ transform: `translateX(${at * 124}px)` }}
    />
  )
}

export function SelectionCheck({ checked }: { checked: boolean }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid size-4 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-[scale,opacity] duration-420 ease-pop',
        checked ? 'scale-100 opacity-100' : 'scale-30 opacity-0',
      )}
    >
      <CheckIcon className="size-2.5" strokeWidth={3} />
    </span>
  )
}

export function ShortcutButton({
  listening,
  ...props
}: React.ComponentProps<typeof Button> & { listening: boolean }) {
  return (
    <Button
      {...props}
      variant="outline"
      className={cn(
        'h-9 min-w-39 gap-1.5 rounded-lg border-border bg-input/30 px-2 text-xs font-normal',
        listening && 'border-ring ring-3 ring-ring/20',
      )}
    />
  )
}

export function KeyCap({ down, children }: { down?: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex h-6 min-w-6.5 items-center justify-center gap-1 rounded-md bg-linear-to-b from-[color-mix(in_oklab,var(--foreground)_21%,var(--card))] to-[color-mix(in_oklab,var(--foreground)_15%,var(--card))] px-1.75 text-xs font-medium text-foreground shadow-[inset_0_1px_0_var(--border),0_0_0_1px_color-mix(in_oklab,var(--background)_60%,transparent),0_2px_0_1px_color-mix(in_oklab,var(--foreground)_6%,var(--background)),0_3px_5px_1px_var(--shell-shadow)] transition-transform duration-200 ease-spring',
        down && 'translate-y-0.5 scale-95',
      )}
    >
      {children}
    </span>
  )
}

// One recording sound: the radio option plus its play button. `playing` lights the waves.
export function SoundRow({ playing, children }: { playing: boolean; children: ReactNode }) {
  return (
    <div
      data-playing={playing ? '' : undefined}
      className="group/sound flex items-center pr-2 not-first:border-t hover:bg-foreground/3"
    >
      {children}
    </div>
  )
}

export function SoundWaves({ selected, children }: { selected: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'flex gap-4.5 group-hover/sound:text-foreground group-data-[playing]/sound:text-foreground',
        selected ? 'text-foreground' : 'text-muted-foreground/60',
      )}
    >
      {children}
    </span>
  )
}

export function SoundWave({
  peaks,
  duration,
  playing,
}: {
  peaks: readonly number[]
  duration: number
  playing: boolean
}) {
  const style: CSSProperties & { '--wave-duration': string } = {
    '--wave-duration': `${duration}ms`,
  }

  return (
    <span
      aria-hidden="true"
      data-playing={playing ? '' : undefined}
      className="group/wave inline-flex h-5 items-center gap-0.5"
      style={style}
    >
      {peaks.map((peak, index) => {
        const style: CSSProperties & { '--wave-delay': string } = {
          height: `${Math.max(10, peak * 100)}%`,
          opacity: peak ? 1 : 0.35,
          '--wave-delay': `${index * 4}ms`,
        }

        return (
          <i
            key={index}
            className="w-0.5 rounded-full bg-current group-data-[playing]/wave:animate-[sound-wave_var(--wave-duration)_linear_var(--wave-delay)]"
            style={style}
          />
        )
      })}
    </span>
  )
}

export function SoundOption(props: React.ComponentProps<typeof RadioGroupOption>) {
  return (
    <RadioGroupOption
      {...props}
      className="flex h-10.5 min-w-0 flex-1 items-center gap-3 px-3.5 text-left text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring data-checked:font-medium"
    />
  )
}

export function SettingsPanel({ children }: { children: ReactNode }) {
  return <div className="px-3.5 pt-2 pb-3.5 @min-[600px]/page:pl-13.5">{children}</div>
}

export function PatternToken({ kind, children }: { kind: 'project' | 'any'; children: ReactNode }) {
  return (
    <span
      className={cn(
        'shrink-0 rounded-[5px] px-1.5 text-[11.5px] leading-4.25',
        kind === 'project'
          ? 'bg-primary font-semibold text-primary-foreground'
          : 'bg-foreground/8 text-muted-foreground',
      )}
    >
      {children}
    </span>
  )
}

export function PatternMark({ project, children }: { project: boolean; children: ReactNode }) {
  return (
    <span
      className={cn(
        'rounded-sm py-0.5',
        project ? 'bg-primary text-primary-foreground' : 'bg-foreground/12',
      )}
    >
      {children}
    </span>
  )
}

export function PatternInsert(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      {...props}
      variant="ghost"
      size="xs"
      className="h-5.5 min-w-5.5 rounded-[5px] bg-foreground/6 px-1.5 font-mono text-[11px] disabled:hidden"
    />
  )
}

export function PatternInput({
  overlay,
  actions,
  ...props
}: React.ComponentProps<typeof InputGroupInput> & { overlay: ReactNode; actions: ReactNode }) {
  const view = useRef<HTMLSpanElement>(null)
  return (
    <InputGroup>
      <div className="relative h-full min-w-0 flex-1 overflow-hidden">
        <span
          ref={view}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden px-2.5 font-mono text-xs leading-7.5 whitespace-pre"
        >
          {overlay}
        </span>
        <InputGroupInput
          {...props}
          className="absolute inset-0 h-full w-full px-2.5 font-mono text-xs text-transparent caret-foreground selection:text-transparent"
          onScroll={(event) => {
            if (view.current) view.current.scrollLeft = event.currentTarget.scrollLeft
          }}
        />
      </div>
      <InputGroupAddon align="inline-end" className="gap-0.75">
        {actions}
      </InputGroupAddon>
    </InputGroup>
  )
}

export function RuleGrip(props: React.ComponentProps<typeof Button>) {
  return (
    <Button
      {...props}
      variant="ghost"
      size="icon-xs"
      className="cursor-grab touch-none active:cursor-grabbing"
    />
  )
}

export function PillDockOption({
  dock,
  ...props
}: Omit<React.ComponentProps<typeof RadioGroupOption>, 'value' | 'children'> & {
  dock: Extract<Settings['pillPosition'], string>
}) {
  return (
    <RadioGroupOption
      {...props}
      value={dock}
      aria-label={dock[0]?.toUpperCase() + dock.slice(1)}
      className="group/dock block rounded-lg text-center outline-none press focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <span
        aria-hidden="true"
        className="relative block h-15 w-22 overflow-hidden rounded-lg border bg-surface shadow-sm transition-[transform,box-shadow] duration-300 ease-spring group-hover/dock:-translate-y-0.5 group-data-checked/dock:ring-2 group-data-checked/dock:ring-primary group-data-checked/dock:ring-offset-2 group-data-checked/dock:ring-offset-card"
      >
        <span className="absolute inset-x-0 top-0 h-3 border-b bg-muted/40" />
        <span
          className={cn(
            'absolute flex h-2.5 w-6 items-center justify-center gap-0.5 rounded-full bg-foreground/70 shadow-sm transition-[left,right,transform] duration-300 ease-spring',
            dock === 'left' && 'bottom-2 left-2',
            dock === 'center' && 'bottom-2 left-1/2 -translate-x-1/2',
            dock === 'right' && 'bottom-2 right-2',
            dock === 'notch' && 'top-0 left-1/2 h-2 w-8 -translate-x-1/2 rounded-none rounded-b-sm',
          )}
        >
          {[0, 1, 2].map((dot) => <i key={dot} className="size-0.5 rounded-full bg-background" />)}
        </span>
      </span>
      <span className="mt-2 block text-xs capitalize text-muted-foreground group-data-checked/dock:text-foreground">{dock}</span>
    </RadioGroupOption>
  )
}

export function SettingsJson({ children }: { children: ReactNode }) {
  return <pre className="font-mono text-xs leading-relaxed whitespace-pre-wrap break-words">{children}</pre>
}
