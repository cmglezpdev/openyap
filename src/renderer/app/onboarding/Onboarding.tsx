import { useEffect, useRef, useState } from 'react'
import { AudioLines, BookOpen, Check, KeyRound, Mic, Sparkles } from 'lucide-react'
import { appPage } from '@shared/app-ipc'
import type { AppEventPayload, SettingsView } from '@shared/app-ipc'
import { defaultHotkeys, formatShortcut } from '@shared/hotkeys'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Kbd } from '@/components/ui/kbd'
import {
  SetupExample,
  SetupGroup,
  SetupHero,
  SetupLayout,
  SetupText,
  SetupTitle,
} from '@/components/ui/setup'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import { Field, FieldLabel } from '@/components/ui/field'
import { KeyForm } from '@/models/KeyForm'
import { KeysPage } from '@/models/KeysPage'
import { SpeechPage } from '@/models/SpeechPage'
import { CleanupPage } from '@/models/CleanupPage'
import { Page, PageActionsSlot } from '@/components/page'
import { MicrophoneTest } from './MicrophoneTest'
import { steps, stepStatuses } from './steps'
import type { OnboardingStep } from './steps'
import type { Permissions } from './use-permissions'

// The pages embedded in setup link to app pages, such as Manage keys. Setup opens the matching step instead.
const pageSteps: Partial<Record<AppEventPayload<'navigate'>, OnboardingStep>> = {
  keys: 'key',
  speech: 'models',
  cleanup: 'models',
}

const intros = [
  {
    id: 'what',
    title: 'What it does',
    heading: 'Talk, and it types.',
    text: 'Dictate into the app you are using. Your words appear where your cursor is.',
    icon: AudioLines,
    example: {
      title: 'In any text field',
      after: 'Send the recap in five minutes. The launch moved to Thursday.',
    },
  },
  {
    id: 'cleanup',
    title: 'Cleanup',
    heading: 'Your words, cleaned up.',
    text: 'An optional cleanup model adds punctuation and removes filler words.',
    icon: Sparkles,
    example: {
      title: 'Cleanup, optional',
      before: 'um lets move the launch to thursday',
      after: "Let's move the launch to Thursday.",
    },
  },
  {
    id: 'dictionary',
    title: 'Dictionary',
    heading: 'Names spelled your way.',
    text: 'Add names and terms to your Dictionary. Cleanup uses them in your dictations.',
    icon: BookOpen,
    example: {
      title: 'Your Dictionary',
      before: 'I use open yap to write.',
      after: 'I use OpenYap to write.',
    },
  },
  {
    id: 'key',
    title: 'Your own key',
    heading: 'Choose who transcribes.',
    text: 'Use Vercel AI Gateway or an OpenAI-compatible provider. Your provider bills you for usage.',
    icon: KeyRound,
    example: {
      title: 'Bring your own provider',
      after:
        'Vercel AI Gateway or an OpenAI-compatible endpoint. Your key stays encrypted on this Mac.',
    },
  },
]

export function Onboarding({
  settings,
  permissions,
  onFinish,
}: {
  settings: SettingsView
  permissions: Permissions
  onFinish(): void
}) {
  const [step, setStep] = useState<OnboardingStep>('intro')
  const [intro, setIntro] = useState('what')
  const [waiting, setWaiting] = useState(false)
  const [error, setError] = useState('')
  const [text, setText] = useState('')
  // The models tab outlives the step, so a link to Cleanup opens its tab.
  const [models, setModels] = useState<'speech' | 'cleanup'>('speech')
  // Where the embedded Keys page puts its Add key button.
  const [actions, setActions] = useState<HTMLElement | null>(null)
  const textarea = useRef<HTMLTextAreaElement>(null)

  const status = stepStatuses({
    ...permissions,
    settings,
    waiting: { microphone: waiting, accessibility: permissions.asking },
    text,
  })

  const ready = status.try !== 'Locked'
  const current = steps.find(({ id }) => id === step)
  const hotkeys = settings.hotkeys ?? defaultHotkeys

  useEffect(() => {
    const open = () => {
      if (!location.hash) return

      const page = appPage.safeParse(location.hash.slice(1)).data
      const next = page && pageSteps[page]

      // Without the hash, the same link changes it again next time, also for pages setup has no step for.
      history.replaceState(null, '', location.pathname + location.search)

      if (!next) return

      if (page === 'speech' || page === 'cleanup') setModels(page)

      setStep(next)
    }

    // A window can open on a page, such as after a renderer crash, so setup starts on its step.
    open()
    window.addEventListener('hashchange', open)

    return () => window.removeEventListener('hashchange', open)
  }, [])

  const shortcut = (kind: 'toggle' | 'hold') =>
    hotkeys[kind] ? formatShortcut(hotkeys[kind]) : 'Not set'

  async function requestMicrophone() {
    setWaiting(true)
    setError('')

    try {
      const reply = await window.openyapApp.requestMicrophone()

      if (!reply.ok) setError(reply.error)
    } catch {
      setError('Could not request microphone permission')
    } finally {
      setWaiting(false)
    }
  }

  const footer = (
    <>
      <Button
        variant="ghost"
        disabled={step === 'intro' && intro === 'what'}
        onClick={() => {
          if (step === 'intro')
            setIntro(
              intros[Math.max(0, intros.findIndex(({ id }) => id === intro) - 1)]?.id ?? 'what',
            )
          else
            setStep(steps[Math.max(0, steps.findIndex(({ id }) => id === step) - 1)]?.id ?? 'intro')
        }}
      >
        Back
      </Button>
      {step === 'try' ? (
        <div className="flex gap-2">
          <Button variant="ghost" disabled={!ready} onClick={onFinish}>
            Skip for now
          </Button>
          <Button disabled={!ready || !text.trim()} onClick={onFinish}>
            Finish setup
          </Button>
        </div>
      ) : (
        <Button
          disabled={Boolean(current?.required && status[current.id] !== 'Done')}
          onClick={() => {
            if (step === 'intro' && intro !== 'key')
              setIntro(intros[intros.findIndex(({ id }) => id === intro) + 1]?.id ?? 'key')
            else setStep(steps[steps.findIndex(({ id }) => id === step) + 1]?.id ?? 'try')
          }}
        >
          {step === 'intro' && intro === 'key' ? 'Set up OpenYap' : 'Continue'}
        </Button>
      )}
    </>
  )

  const rail = step !== 'intro' && (
    <>
      <SetupTitle>Set up OpenYap</SetupTitle>
      {(['Permissions', 'Provider', 'Try it'] as const).map((group) => (
        <div key={group}>
          <SetupGroup>{group}</SetupGroup>
          <div className="space-y-1">
            {steps
              .filter((item) => item.group === group && item.id !== 'intro')
              .map((item) => (
                <Button
                  key={item.id}
                  variant="checklist"
                  aria-current={step === item.id ? 'step' : undefined}
                  disabled={item.id === 'try' && !ready}
                  onClick={() => setStep(item.id)}
                >
                  <span className="min-w-0 flex-1">{item.title}</span>
                  <Badge
                    variant={
                      status[item.id] === 'Done'
                        ? 'done'
                        : status[item.id] === 'Denied'
                          ? 'destructive'
                          : 'outline'
                    }
                  >
                    {status[item.id] === 'Done' && <Check />}
                    {status[item.id]}
                  </Badge>
                </Button>
              ))}
          </div>
        </div>
      ))}
      <Button variant="ghost" onClick={() => setStep('intro')}>
        About OpenYap
      </Button>
    </>
  )

  return (
    <SetupLayout rail={rail} footer={footer}>
      {step === 'intro' ? (
        <Tabs
          value={intro}
          onValueChange={(value) => {
            if (typeof value === 'string') setIntro(value)
          }}
          className="mx-auto h-full max-w-3xl gap-2"
        >
          <SetupGroup>Welcome to OpenYap</SetupGroup>
          {intros.map(({ id, heading, text: copy, icon: Icon, example }) => (
            <TabsContent key={id} value={id}>
              <div className="flex h-full flex-col gap-3">
                <SetupTitle>{heading}</SetupTitle>
                <SetupText>{copy}</SetupText>
                <SetupHero className="flex-1">
                  <SetupExample {...example} icon={<Icon />} />
                  <SetupText>
                    <Kbd>{shortcut('toggle')}</Kbd> to start and stop. Hold{' '}
                    <Kbd>{shortcut('hold')}</Kbd> to speak.
                  </SetupText>
                </SetupHero>
              </div>
            </TabsContent>
          ))}
          <TabsList variant="segmented" aria-label="About OpenYap" className="mx-auto">
            {intros.map(({ id, title }) => (
              <TabsTrigger key={id} value={id}>
                {title}
              </TabsTrigger>
            ))}
          </TabsList>
          <SetupText>
            OpenYap sends anonymous usage counts, never text. Turn this off in Settings.
          </SetupText>
        </Tabs>
      ) : (
        <div key={step} className="mx-auto max-w-4xl space-y-3 animate-swap">
          <SetupTitle>{current?.title}</SetupTitle>
          {step === 'microphone' && (
            <>
              <SetupText>
                Let OpenYap hear you. Audio is sent to your provider when you dictate.
              </SetupText>
              <SetupHero compact>
                <Mic />
                <Badge variant={status.microphone === 'Done' ? 'done' : 'outline'}>
                  {status.microphone}
                </Badge>
              </SetupHero>
              {permissions.microphone === 'granted' ? (
                <MicrophoneTest />
              ) : permissions.microphone === 'restricted' ? (
                <SetupText>
                  The administrator of this Mac blocks the microphone, and System Settings cannot
                  change that. Ask them to allow it.
                </SetupText>
              ) : (
                <>
                  <SetupText>
                    System Settings → Privacy &amp; Security → Microphone. Enable OpenYap, then
                    return here.
                  </SetupText>
                  <Button
                    disabled={permissions.microphone === null || waiting}
                    onClick={() => {
                      void requestMicrophone()
                    }}
                  >
                    {permissions.microphone === 'not-determined'
                      ? 'Allow microphone'
                      : 'Open Microphone settings'}
                  </Button>
                </>
              )}
            </>
          )}
          {step === 'accessibility' && (
            <>
              <SetupText>Paste your dictation and use global shortcuts.</SetupText>
              <SetupHero compact>
                <Check />
                <Badge variant={status.accessibility === 'Done' ? 'done' : 'outline'}>
                  {status.accessibility}
                </Badge>
              </SetupHero>
              <SetupText>
                System Settings → Privacy &amp; Security → Accessibility. Enable OpenYap.
              </SetupText>
              <SetupText>
                If the switch is on but OpenYap still waits, toggle it off and on.
              </SetupText>
              {permissions.accessibility !== 'granted' && (
                <Button
                  onClick={() => {
                    void permissions.requestAccessibility()
                  }}
                >
                  Allow Accessibility
                </Button>
              )}
            </>
          )}
          {step === 'key' && (
            <>
              <SetupText>An API key is required. Add one from your provider to continue.</SetupText>
              {settings.keys.length > 0 && (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <Badge variant="done">
                      <Check />
                      API key saved
                    </Badge>
                    <div ref={setActions} className="flex gap-2" />
                  </div>
                  <PageActionsSlot value={actions}>
                    <Page active>
                      <KeysPage />
                    </Page>
                  </PageActionsSlot>
                </>
              )}
              {settings.keys.length === 0 && (
                <Card className="max-w-xl">
                  <CardContent>
                    <KeyForm wide onAdded={() => {}} />
                  </CardContent>
                </Card>
              )}
            </>
          )}
          {step === 'models' && (
            <>
              <SetupText>Choose a speech to text model to continue. Cleanup is optional.</SetupText>
              <Page active>
                <Tabs
                  value={models}
                  onValueChange={(value) => {
                    if (value === 'speech' || value === 'cleanup') setModels(value)
                  }}
                >
                  <TabsList variant="segmented" aria-label="Setup models">
                    <TabsTrigger value="speech">Speech to text</TabsTrigger>
                    <TabsTrigger value="cleanup">Cleanup, optional</TabsTrigger>
                  </TabsList>
                  <TabsContent value="speech" className="mt-4">
                    <SpeechPage />
                  </TabsContent>
                  <TabsContent value="cleanup" className="mt-4">
                    <CleanupPage />
                  </TabsContent>
                </Tabs>
              </Page>
            </>
          )}
          {step === 'try' && (
            <>
              <SetupText>
                Click the box, then press <Kbd>{shortcut('toggle')}</Kbd> to start and stop, or hold{' '}
                <Kbd>{shortcut('hold')}</Kbd> while speaking. Your first dictation will appear here.
              </SetupText>
              {permissions.accessibility !== 'granted' && (
                <SetupText>
                  Allow Accessibility to paste into this box. You can also copy your dictation from
                  History.
                </SetupText>
              )}
              <Field>
                <FieldLabel htmlFor="first-dictation">Your first dictation</FieldLabel>
                <Textarea
                  ref={textarea}
                  id="first-dictation"
                  size="pane"
                  value={text}
                  onChange={(event) => setText(event.target.value)}
                  placeholder="Try saying: This is my first dictation with OpenYap."
                  autoFocus
                />
              </Field>
              <Button
                variant="outline"
                disabled={!ready}
                onClick={() => {
                  textarea.current?.focus()
                  setError('')

                  void window.openyapApp
                    .toggleDictation()
                    .then((reply) => {
                      if (!reply.ok) setError(reply.error)
                    })
                    .catch(() => setError('Could not start dictation'))
                }}
              >
                <Mic />
                Start / stop dictation
              </Button>
              <SetupText>
                Press once to record, then again to finish. Watch the floating pill for progress.
              </SetupText>
            </>
          )}
        </div>
      )}
      {(error || permissions.error) && (
        <Alert variant="destructive" className="mt-4">
          <AlertDescription>{error || permissions.error}</AlertDescription>
        </Alert>
      )}
    </SetupLayout>
  )
}
