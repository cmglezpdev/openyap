import { AudioLines, WandSparkles } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import type { ModelRole } from '@shared/settings'

export const roles: Record<
  ModelRole,
  { name: string; page: 'speech' | 'cleanup'; icon: LucideIcon; sampleId: string }
> = {
  transcription: {
    name: 'Speech to text',
    page: 'speech',
    icon: AudioLines,
    sampleId: 'whisper-large-v3',
  },
  cleanup: {
    name: 'Cleanup',
    page: 'cleanup',
    icon: WandSparkles,
    sampleId: 'llama-3.3-70b',
  },
}

export const modelRoles = ['transcription', 'cleanup'] as const satisfies ModelRole[]
