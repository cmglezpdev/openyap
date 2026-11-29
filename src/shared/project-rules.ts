import { z } from 'zod'

export const projectRule = z.object({
  bundleId: z.string().trim().min(1),
  pattern: z.string().refine(value => value.split('{project}').length === 2, 'Include {project} exactly once'),
}).strict()
export type ProjectRule = z.infer<typeof projectRule>

export function compileProjectPattern(pattern: string): RegExp {
  const expression = pattern.split(/(\{project\}|\*)/).map(part =>
    part === '{project}' ? '(.+?)' : part === '*' ? '.*' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('')
  return new RegExp(`^${expression}$`, 's')
}
