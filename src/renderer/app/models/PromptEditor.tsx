import { Check, RotateCcw } from 'lucide-react'
import { defaultCleanupPrompt } from '@shared/settings'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/kbd'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { maxPrompt } from './use-prompt'
import type { Prompt } from './use-prompt'

const number = new Intl.NumberFormat('en-US')

export function PromptEditor({ prompt }: { prompt: Prompt }) {
  const { text, dirty, busy } = prompt

  return (
    <section className="grid gap-2" aria-labelledby="prompt-title">
      <div className="flex min-h-5 items-center gap-2.5">
        <h2 id="prompt-title" className="text-[14px] font-medium">
          Prompt
        </h2>
        <span role="status" aria-label="Prompt state">
          <span
            key={String(dirty)}
            className={`flex animate-title items-center gap-1.25 text-xs ${dirty ? '' : 'text-muted-foreground'}`}
          >
            {dirty ? (
              <span className="size-1.5 rounded-full bg-foreground" aria-hidden="true" />
            ) : (
              <Check className="size-3" aria-hidden="true" />
            )}
            {dirty ? 'Unsaved' : 'Saved'}
          </span>
        </span>
        <span className="ml-auto text-xs text-muted-foreground tabular-nums">
          {number.format(text.length)} / {number.format(maxPrompt)}
        </span>
      </div>
      <Textarea
        aria-label="Cleanup prompt"
        className="max-h-80 min-h-23"
        maxLength={maxPrompt}
        value={text}
        onChange={(event) => prompt.set(event.target.value)}
        onKeyDown={(event) => {
          if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
            event.preventDefault()
            void prompt.save()
          }
        }}
      />
      <div className="flex min-h-7 items-center gap-1.5">
        <Button
          variant="ghost"
          size="sm"
          className="-ml-2"
          disabled={text === defaultCleanupPrompt}
          onClick={prompt.reset}
        >
          <RotateCcw />
          Reset to default
        </Button>
        <span className="flex-1" />
        {dirty && (
          <Button variant="ghost" size="sm" onClick={prompt.discard}>
            Discard
          </Button>
        )}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                size="sm"
                disabled={!dirty || busy || !text.trim()}
                onClick={() => {
                  void prompt.save()
                }}
              />
            }
          >
            Save
          </TooltipTrigger>
          <TooltipContent>
            Save <Kbd>⌘S</Kbd>
          </TooltipContent>
        </Tooltip>
      </div>
    </section>
  )
}
