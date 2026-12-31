import { useEffect, useState, useSyncExternalStore } from 'react'
import { openMicrophone } from '@renderer/microphone/microphone'
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Progress, ProgressLabel } from '@/components/ui/progress'
import { SetupText } from '@/components/ui/setup'
import { reducedMotion } from '@/lib/motion'
import { useSettings } from '@/settings/settings-context'

const subscribe = (change: () => void) => {
  document.addEventListener('visibilitychange', change)

  return () => document.removeEventListener('visibilitychange', change)
}

export function MicrophoneTest() {
  const microphone = useSettings().settings?.microphone ?? null
  const [level, setLevel] = useState(0)
  const [error, setError] = useState('')
  // Try again starts the test over.
  const [attempt, setAttempt] = useState(0)
  // Closing the window only hides it, so the test must release the microphone itself.
  const hidden = useSyncExternalStore(subscribe, () => document.hidden)

  useEffect(() => {
    if (hidden) return

    let active = true
    let stream: MediaStream | undefined
    let context: AudioContext | undefined
    let timer: ReturnType<typeof setInterval> | undefined

    void openMicrophone(microphone)
      .then(async (input) => {
        if (!active) {
          input.getTracks().forEach((track) => track.stop())

          return
        }

        stream = input
        context = new AudioContext()

        const analyser = context.createAnalyser()

        analyser.fftSize = 256
        context.createMediaStreamSource(input).connect(analyser)
        await context.resume()
        if (!active) return

        setError('')

        const data = new Uint8Array(analyser.fftSize)

        timer = setInterval(
          () => {
            analyser.getByteTimeDomainData(data)

            const rms = Math.sqrt(
              data.reduce((sum, sample) => sum + ((sample - 128) / 128) ** 2, 0) / data.length,
            )

            setLevel(Math.min(100, Math.round(rms * 400)))
          },
          reducedMotion() ? 250 : 50,
        )
      })
      .catch(() => {
        if (active)
          setError(
            'The microphone could not start. Check the selected input in System Settings → Sound.',
          )
      })

    return () => {
      active = false
      clearInterval(timer)
      stream?.getTracks().forEach((track) => track.stop())
      void context?.close()
      setLevel(0)
    }
  }, [hidden, attempt, microphone])

  return (
    <div className="space-y-3">
      <Progress value={level} aria-label="Microphone level">
        <ProgressLabel>Microphone level</ProgressLabel>
      </Progress>
      <SetupText>Speak and watch the level move.</SetupText>
      {error && (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
          <AlertAction>
            <Button variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>
              Try again
            </Button>
          </AlertAction>
        </Alert>
      )}
    </div>
  )
}
