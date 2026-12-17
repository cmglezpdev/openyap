import { z } from 'zod'

// The shape keeps a link built from a version on its GitHub release page.
export const releaseVersion = z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.]+)?$/)

export const releaseSchema = z
  .object({
    version: z.string().min(1),
    notes: z.array(z.object({ title: z.string(), items: z.array(z.string()) }).strict()),
  })
  .strict()

export type Release = z.infer<typeof releaseSchema>

export const updateStateSchema = z.discriminatedUnion('kind', [
  z
    .object({
      kind: z.literal('unsupported'),
      reason: z.enum(['development', 'read-only-location']),
    })
    .strict(),
  z.object({ kind: z.literal('idle'), checkedAt: z.number().nullable() }).strict(),
  z.object({ kind: z.literal('checking') }).strict(),
  z.object({ kind: z.literal('available'), release: releaseSchema }).strict(),
  z
    .object({
      kind: z.literal('downloading'),
      release: releaseSchema,
      received: z.number().nonnegative(),
      total: z.number().nonnegative(),
    })
    .strict(),
  z
    .object({
      kind: z.literal('waiting'),
      release: releaseSchema,
      stage: z.enum(['download', 'install']),
    })
    .strict(),
  z.object({ kind: z.literal('installing'), release: releaseSchema }).strict(),
  z.discriminatedUnion('retry', [
    z.object({ kind: z.literal('error'), message: z.string(), retry: z.literal('check') }).strict(),
    z
      .object({
        kind: z.literal('error'),
        message: z.string(),
        retry: z.literal('download'),
        release: releaseSchema,
      })
      .strict(),
  ]),
])

export type UpdateState = z.infer<typeof updateStateSchema>
