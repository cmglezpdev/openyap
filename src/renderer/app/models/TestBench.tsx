import { useEffect, useRef } from 'react'
import { Play, WandSparkles } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Collapse } from '@/components/motion'
import { usePage } from '@/components/page'
import { Button } from '@/components/ui/button'
import { ChoiceList, ChoiceMarker, ChoiceRow } from '@/components/ui/choice-list'
import { FieldError } from '@/components/ui/field'
import { Textarea } from '@/components/ui/textarea'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { animate, reducedMotion, useFlip } from '@/lib/motion'
import type { CatalogModel } from './catalog'
import { DictateButton } from './DictateButton'
import { requestCost, seconds } from './pricing'
import { promptSamples } from './samples'
import { TestResult } from './TestResult'
import type { Bench } from './use-bench'
import { useDictation } from './use-dictation'
import { maxPrompt } from './use-prompt'
import type { Prompt } from './use-prompt'

function LastRuns({ bench, prompt }: { bench: Bench; prompt: Prompt }) {
  const { runs, shown } = bench
  const list = useFlip<HTMLDivElement>(runs.map((run) => run.id).join())

  return (
    <div className="grid gap-1.5 pt-2">
      <div className="text-xs leading-4 font-medium text-muted-foreground">Last runs</div>
      <ChoiceList ref={list} chooseOnFocus aria-label="Last runs" className="-mx-2">
        <ChoiceMarker variant="plain" />
        {runs.map((run) => {
          const name = bench.promptName(run.prompt)

          return (
            <ChoiceRow
              key={run.id}
              data-key={`run${run.id}`}
              variant="plain"
              className="grid min-h-8 grid-cols-[14px_14px_minmax(0,1fr)_auto_48px_66px] gap-2.5"
              checked={run.id === shown?.id}
              tabStop={run.id === shown?.id}
              label={`Run ${run.id}, ${name}, ${run.model?.label ?? 'no model'}`}
              onChoose={() => bench.show(run.id)}
            >
              <span className="text-muted-foreground tabular-nums">{run.id}</span>
              <Logo id={run.model?.by.id ?? 'generic'} className="size-3.25" />
              <span className="flex min-w-0 gap-2 whitespace-nowrap">
                {name}
                <span className="truncate text-muted-foreground @max-[640px]/page:hidden">
                  {run.model?.label}
                </span>
              </span>
              <span className="relative">
                {run.prompt !== prompt.text && (
                  <Tooltip>
                    <TooltipTrigger
                      render={
                        <Button
                          variant="ghost"
                          size="xs"
                          onClick={() =>
                            prompt.use(run.prompt, `The editor shows the prompt of run ${run.id}`)
                          }
                        />
                      }
                    >
                      Use prompt
                    </TooltipTrigger>
                    <TooltipContent>
                      {run.prompt.length > 180 ? `${run.prompt.slice(0, 180)}…` : run.prompt}
                    </TooltipContent>
                  </Tooltip>
                )}
              </span>
              <span className="text-right text-muted-foreground tabular-nums">
                {run.ok ? (
                  seconds(run.value.elapsedMs)
                ) : (
                  <span className="text-destructive">Failed</span>
                )}
              </span>
              <span className="text-right text-muted-foreground tabular-nums">
                {run.ok && run.value.costUsd !== null ? requestCost(run.value.costUsd) : '—'}
              </span>
            </ChoiceRow>
          )
        })}
      </ChoiceList>
    </div>
  )
}

/** Runs the prompt of the editor, saved or not, on a text. */
export function TestBench({
  bench,
  prompt,
  model,
  speechModel,
  dictionaryWords,
}: {
  bench: Bench
  prompt: Prompt
  model: CatalogModel | null
  speechModel: string | null
  dictionaryWords: number
}) {
  const { active } = usePage()
  const { text, setText } = bench
  const input = useRef<HTMLTextAreaElement>(null)
  const typing = useRef<ReturnType<typeof setInterval>>(undefined)
  const sample = promptSamples.find((item) => item.text === text)

  function stopTyping() {
    clearInterval(typing.current)
  }

  useEffect(() => stopTyping, [])

  const { state, start, stop, cancel } = useDictation({
    active,
    onText(heard) {
      stopTyping()
      if (reducedMotion()) return setText(heard)

      const parts = heard.split(' ')
      let count = 0

      typing.current = setInterval(() => {
        count++
        setText(parts.slice(0, count).join(' '))
        if (count >= parts.length) stopTyping()
      }, 28)
    },
  })

  function edit(next: string) {
    stopTyping()
    setText(next)
  }

  return (
    <section className="grid gap-2" aria-labelledby="test-title">
      <div className="flex min-h-5 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h2 id="test-title" className="mr-auto text-[14px] font-medium">
          Test
        </h2>
        <div className="flex min-w-0 items-center gap-1.5 text-xs leading-4 text-muted-foreground">
          {model ? (
            <Logo id={model.by.id} className="size-3.25 text-foreground" />
          ) : (
            <WandSparkles className="size-3.25 shrink-0 text-foreground" aria-hidden="true" />
          )}
          <span className="truncate">{model ? model.label : 'No model'}</span>
          <span aria-hidden="true">·</span>
          <span className={prompt.dirty ? 'shrink-0 text-foreground' : 'shrink-0'}>
            {prompt.dirty ? 'draft prompt' : 'saved prompt'}
          </span>
          {dictionaryWords > 0 && (
            <>
              <span aria-hidden="true">·</span>
              <Button
                variant="text"
                size="inline"
                onClick={() => {
                  location.hash = 'dictionary'
                }}
              >
                {dictionaryWords} dictionary word{dictionaryWords === 1 ? '' : 's'}
              </Button>
            </>
          )}
        </div>
      </div>
      <ToggleGroup
        variant="pill"
        size="xs"
        spacing={1}
        aria-label="Samples"
        className="flex-wrap"
        value={sample ? [sample.label] : []}
        onValueChange={([label]) => {
          const next = promptSamples.find((item) => item.label === label)

          if (!next) return

          edit(next.text)
          if (input.current)
            animate(input.current, [{ opacity: 0.2 }, { opacity: 1 }], { duration: 260 })
        }}
      >
        {promptSamples.map((item) => (
          <ToggleGroupItem key={item.label} value={item.label}>
            {item.label}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <div className="grid grid-cols-2 gap-3 @max-[700px]/page:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-2">
          <Textarea
            ref={input}
            aria-label="Text to clean"
            placeholder="Write badly, paste something, or dictate"
            className="max-h-65 min-h-33 flex-1"
            maxLength={maxPrompt}
            value={text}
            onChange={(event) => edit(event.target.value)}
          />
          <div className="flex min-h-7 items-center gap-1.5">
            <DictateButton
              state={state}
              speechModel={speechModel}
              onStart={() => {
                stopTyping()
                void start()
              }}
              onStop={stop}
              onCancel={cancel}
            />
            <Button
              size="sm"
              className="ml-auto"
              disabled={!bench.canRun}
              onClick={() => {
                void bench.run()
              }}
            >
              <Play />
              {bench.running ? 'Running' : 'Run'}
              <span className="text-[11px] opacity-60" aria-hidden="true">
                ⌘↵
              </span>
            </Button>
          </div>
          {state.type === 'idle' && state.error && <FieldError>{state.error}</FieldError>}
        </div>
        <TestResult bench={bench} />
      </div>
      <Collapse open={bench.runs.length > 1}>
        <LastRuns bench={bench} prompt={prompt} />
      </Collapse>
    </section>
  )
}
