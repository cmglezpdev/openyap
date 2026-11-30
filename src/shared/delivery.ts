import { z } from 'zod'

export const deliveryTarget = z
  .object({
    bundleId: z.string(),
    appName: z.string(),
    windowTitle: z.string().nullable(),
    project: z.string().nullable(),
  })
  .strict()

export type DeliveryTarget = z.infer<typeof deliveryTarget>
