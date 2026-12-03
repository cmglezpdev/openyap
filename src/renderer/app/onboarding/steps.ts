import type { MicrophoneAccess, SettingsView } from '@shared/app-ipc'

export type OnboardingStep = 'intro' | 'microphone' | 'accessibility' | 'key' | 'models' | 'try'
export type StepStatus = 'Not asked' | 'Waiting' | 'Denied' | 'Done' | 'Required' | 'Locked'

export const steps: readonly {
  id: OnboardingStep
  title: string
  group: 'Permissions' | 'Provider' | 'Try it'
  required: boolean
}[] = [
  { id: 'intro', title: 'Welcome', group: 'Try it', required: false },
  { id: 'microphone', title: 'Microphone', group: 'Permissions', required: false },
  { id: 'accessibility', title: 'Accessibility', group: 'Permissions', required: false },
  { id: 'key', title: 'API key', group: 'Provider', required: true },
  { id: 'models', title: 'Models', group: 'Provider', required: true },
  { id: 'try', title: 'First dictation', group: 'Try it', required: false },
]

export function stepStatuses({
  microphone,
  accessibility,
  settings,
  waiting,
  text,
}: {
  microphone: MicrophoneAccess | null
  accessibility: 'granted' | 'denied' | null
  settings: Pick<SettingsView, 'keys' | 'models'>
  waiting: 'microphone' | 'accessibility' | null
  text: string
}): Record<OnboardingStep, StepStatus> {
  const ready = settings.keys.length > 0 && settings.models.transcription !== null

  return {
    intro: 'Done',
    microphone:
      microphone === 'granted'
        ? 'Done'
        : waiting === 'microphone'
          ? 'Waiting'
          : microphone === 'denied' || microphone === 'restricted'
            ? 'Denied'
            : 'Not asked',
    accessibility:
      accessibility === 'granted'
        ? 'Done'
        : waiting === 'accessibility'
          ? 'Waiting'
          : accessibility === null
            ? 'Not asked'
            : 'Denied',
    key: settings.keys.length ? 'Done' : 'Required',
    models: settings.models.transcription ? 'Done' : 'Required',
    try: !ready ? 'Locked' : text.trim() ? 'Done' : 'Not asked',
  }
}
