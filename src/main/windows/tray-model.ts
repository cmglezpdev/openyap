import type { Session } from '@shared/session'
import { presentationOf } from '@shared/pill'

export function trayModel(sessions: readonly Session[], mainVisible: boolean) {
  const presentation = presentationOf(sessions)

  return [
    [
      {
        id: 'toggle',
        label: presentation.kind === 'recording' ? 'Stop Dictation' : 'Start Dictation',
        enabled: true,
      },
      ...(presentation.kind === 'idle'
        ? []
        : [
            {
              id: 'status',
              label: presentation.kind === 'recording' ? 'Recording…' : `${presentation.label}…`,
              enabled: false,
            },
          ]),
    ],
    [
      { id: 'analytics', label: 'Analytics', enabled: true },
      { id: 'history', label: 'History', enabled: true },
      { id: 'settings', label: 'Settings…', enabled: true },
    ],
    [
      mainVisible
        ? { id: 'hide', label: 'Hide OpenYap', enabled: true }
        : { id: 'open', label: 'Open OpenYap', enabled: true },
      { id: 'quit', label: 'Quit OpenYap', enabled: true },
    ],
  ]
}
