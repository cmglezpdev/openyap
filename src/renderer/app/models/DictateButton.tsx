import { useEffect, useRef } from 'react'
import { LoaderCircle, Mic, Square, X } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/components/ui/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { reducedMotion } from '@/lib/motion'
import type { Dictation } from './use-dictation'

const bars = 18

const clock = (seconds: number) =>
  `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`

function Wave({ analyser }: { analyser: AnalyserNode }) {
  const box = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    if (reducedMotion()) return

    const bins = new Uint8Array(analyser.frequencyBinCount)
    const levels = Array.from({ length: bars }, () => 0)

    // One bar per step from 80 Hz to 8 kHz.
    const bin = (bar: number) =>
      Math.floor((80 * 100 ** (bar / bars) * analyser.fftSize) / analyser.context.sampleRate)

    let frame = 0

    const draw = () => {
      analyser.getByteFrequencyData(bins)

      for (const [index, bar] of [...(box.current?.children ?? [])].entries()) {
        const target = Math.max(...bins.subarray(bin(index), bin(index + 1) + 1), 0) / 255
        const level = levels[index] ?? 0
        const next = level + (target - level) * (target > level ? 0.7 : 0.14)

        levels[index] = next
        if (bar instanceof HTMLElement) bar.style.transform = `scaleY(${0.12 + next * 0.88})`
      }

      frame = requestAnimationFrame(draw)
    }

    draw()

    return () => cancelAnimationFrame(frame)
  }, [analyser])

  return (
    <span ref={box} aria-hidden="true" className="inline-flex h-4 items-center gap-0.5">
      {Array.from({ length: bars }, (_, index) => (
        <i
          key={index}
          className="h-full w-0.5 rounded-full bg-current"
          style={{ transform: 'scaleY(0.12)' }}
        />
      ))}
    </span>
  )
}

export function DictateButton({
  state,
  speechModel,
  onStart,
  onStop,
  onCancel,
}: {
  state: Dictation
  /** The name of the speech model, when there is one. */
  speechModel: string | null
  onStart: () => void
  onStop: () => void
  onCancel: () => void
}) {
  const live = state.type === 'recording'

  return (
    <div
      className="flex items-center gap-1"
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || (state.type !== 'recording' && state.type !== 'starting'))
          return

        event.preventDefault()
        onCancel()
      }}
    >
      <Tooltip disabled={state.type !== 'idle'}>
        <TooltipTrigger
          render={
            <Button
              variant="outline"
              size="sm"
              data-live={live || undefined}
              disabled={state.type === 'reading'}
              focusableWhenDisabled
              onClick={() => {
                if (live) onStop()
                else if (state.type === 'idle') {
                  if (speechModel) onStart()
                  else
                    toast.error('Choose a speech to text model first', {
                      action: {
                        label: 'Open',
                        onClick: () => {
                          location.hash = 'speech'
                        },
                      },
                    })
                }
              }}
            />
          }
        >
          {state.type === 'recording' ? (
            <>
              <Square className="size-2.5 fill-current" />
              <Wave analyser={state.analyser} />
              <span className="tabular-nums">{clock(state.seconds)}</span>
              <span className="sr-only">Stop</span>
            </>
          ) : state.type === 'idle' ? (
            <>
              <Mic />
              Dictate
            </>
          ) : (
            <>
              <LoaderCircle className="animate-spin" />
              {state.type === 'starting' ? 'Starting' : 'Transcribing'}
            </>
          )}
        </TooltipTrigger>
        <TooltipContent>Uses {speechModel ?? 'your speech model'}</TooltipContent>
      </Tooltip>
      {live && (
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label="Cancel the recording"
          className="animate-crossfade"
          onClick={onCancel}
        >
          <X />
        </Button>
      )}
    </div>
  )
}
