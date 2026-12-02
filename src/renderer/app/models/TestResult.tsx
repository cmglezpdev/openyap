import { Fragment, useEffect, useMemo, useRef } from 'react'
import type { ReactNode } from 'react'
import { ChevronDown, CircleAlert, History, WandSparkles } from 'lucide-react'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardFooter } from '@/components/ui/card'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Empty, EmptyDescription, EmptyMedia } from '@/components/ui/empty'
import { Skeleton } from '@/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { reducedMotion } from '@/lib/motion'
import { cn } from '@/lib/utils'
import { CopyText } from '@/components/copy-text'
import { diffWords } from './diff'
import type { DiffPart } from './diff'
import { requestCost, seconds } from './pricing'
import type { Bench, Run } from './use-bench'

const number = new Intl.NumberFormat('en-US')

const look = {
  same: '',
  touch: 'underline decoration-foreground/32 decoration-dotted underline-offset-4',
  cut: 'text-raw decoration-raw/60',
  add: 'rounded-[3px] bg-foreground/11 no-underline ring-1 ring-foreground/11',
}

function Word({ part, index }: { part: Exclude<DiffPart, { kind: 'break' }>; index: number }) {
  const Tag = part.kind === 'cut' ? 'del' : part.kind === 'add' ? 'ins' : 'span'

  return (
    <Tag
      className={cn(look[part.kind], index < 60 && 'animate-swap [animation-fill-mode:backwards]')}
      style={index < 60 ? { animationDelay: `${Math.min(index * 14, 260)}ms` } : undefined}
    >
      {part.text}
    </Tag>
  )
}

function Diff({ before, after }: { before: string; after: string }) {
  const parts = useMemo(() => diffWords(before, after), [before, after])

  return (
    <p className="text-[14px] leading-[1.6] text-pretty wrap-anywhere">
      {parts.map((part, index) =>
        part.kind === 'break' ? (
          <br key={index} />
        ) : (
          <Fragment key={index}>
            {index > 0 && parts[index - 1]?.kind !== 'break' && ' '}
            <Word part={part} index={index} />
          </Fragment>
        ),
      )}
    </p>
  )
}

const Head = ({ children }: { children: ReactNode }) => (
  <div className="flex min-h-9 items-center gap-2 pr-1 pl-3 text-xs text-muted-foreground">
    {children}
  </div>
)

const Body = ({ stale = false, children }: { stale?: boolean; children: ReactNode }) => (
  <div
    className={cn(
      'grid flex-1 content-start gap-2 px-3 pb-3 transition-opacity duration-200',
      stale && 'opacity-45',
    )}
  >
    {children}
  </div>
)

const Fact = ({ hint, children }: { hint: string; children: ReactNode }) => (
  <Tooltip>
    <TooltipTrigger render={<span />}>{children}</TooltipTrigger>
    <TooltipContent>{hint}</TooltipContent>
  </Tooltip>
)

function Finished({ run, bench }: { run: Run; bench: Bench }) {
  const stale = bench.stale(run)
  const title = bench.runs.length > 1 ? `Run ${run.id}` : 'Result'

  const again = (label: string) => (
    <Button
      variant="secondary"
      size="xs"
      disabled={!bench.canRun}
      onClick={() => {
        void bench.run()
      }}
    >
      {label}
    </Button>
  )

  if (!run.ok)
    return (
      <>
        <Head>
          <span className="flex items-center gap-1.5 font-medium text-destructive">
            <CircleAlert className="size-3.25" aria-hidden="true" />
            Failed
          </span>
        </Head>
        <Body>
          <p className="font-medium wrap-anywhere">{run.error}</p>
          <p className="text-muted-foreground">
            In a dictation, OpenYap pastes the raw text when cleanup fails.
          </p>
        </Body>
        <CardFooter size="sm">
          <span>Run {run.id}</span>
          <span className="min-w-0 truncate">{run.model?.label}</span>
          <span className="-mr-1.5 ml-auto">{again('Try again')}</span>
        </CardFooter>
      </>
    )

  const { text, elapsedMs, inputTokens, outputTokens, costUsd } = run.value
  const { against } = bench

  return (
    <>
      <Head>
        <span className="mr-auto font-medium">{title}</span>
        <DropdownMenu>
          <DropdownMenuTrigger render={<Button variant="text-menu" size="inline" />}>
            Changes from {against ? `run ${against.id}` : 'the text'}
            <ChevronDown />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuGroup>
              <DropdownMenuLabel>Show changes from</DropdownMenuLabel>
            </DropdownMenuGroup>
            <DropdownMenuRadioGroup
              value={against?.id ?? 0}
              onValueChange={(id: number) => bench.compare(id || null)}
            >
              <DropdownMenuRadioItem value={0}>The text</DropdownMenuRadioItem>
              {bench.runs
                .filter((other) => other.ok && other.id !== run.id)
                .map((other) => (
                  <DropdownMenuRadioItem key={other.id} value={other.id}>
                    Run {other.id}
                    <span className="truncate text-xs text-muted-foreground">
                      {bench.promptName(other.prompt)}
                    </span>
                  </DropdownMenuRadioItem>
                ))}
            </DropdownMenuRadioGroup>
          </DropdownMenuContent>
        </DropdownMenu>
        <CopyText text={text} label="Copy the result" size="icon-sm" />
      </Head>
      {stale && (
        <Alert role="status" size="sm" className="mx-1.5 mb-2 w-auto animate-title">
          <History aria-hidden="true" />
          <AlertDescription>{stale} after this run</AlertDescription>
          <AlertAction>{again('Run again')}</AlertAction>
        </Alert>
      )}
      <Body stale={stale !== null}>
        <Diff before={against?.ok ? against.value.text : run.text} after={text} />
      </Body>
      <CardFooter size="sm">
        <Fact hint="Time">{seconds(elapsedMs)}</Fact>
        {inputTokens !== null && outputTokens !== null && (
          <Fact hint="Tokens sent and received">
            {number.format(inputTokens)} in · {number.format(outputTokens)} out
          </Fact>
        )}
        <Fact hint="Cost of this run">{requestCost(costUsd)}</Fact>
      </CardFooter>
    </>
  )
}

/** The result of the shown run, as changes from its text or from another run. */
export function TestResult({ bench }: { bench: Bench }) {
  const { running, shown } = bench
  const box = useRef<HTMLDivElement>(null)
  const wasRunning = useRef(false)

  useEffect(() => {
    if (wasRunning.current && !running)
      box.current?.scrollIntoView({
        block: 'nearest',
        behavior: reducedMotion() ? 'auto' : 'smooth',
      })

    wasRunning.current = running !== null
  }, [running])

  return (
    <Card
      ref={box}
      size="flush"
      pane
      role="region"
      aria-label="Result"
      aria-live="polite"
      aria-busy={running !== null}
      className="min-w-0"
    >
      {running ? (
        <>
          <Head>
            <span className="text-shimmer">{running.model?.label ?? 'The model'} is cleaning</span>
          </Head>
          <Body>
            <Skeleton className="h-2.75 w-[88%]" />
            <Skeleton className="h-2.75 w-[96%]" />
            <Skeleton className="h-2.75 w-[61%]" />
          </Body>
        </>
      ) : shown ? (
        <Finished key={shown.id} run={shown} bench={bench} />
      ) : (
        <Empty size="sm">
          <EmptyMedia>
            <WandSparkles className="size-4" aria-hidden="true" />
          </EmptyMedia>
          <EmptyDescription>The cleaned text shows here</EmptyDescription>
        </Empty>
      )}
    </Card>
  )
}
