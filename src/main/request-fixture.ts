import { z } from 'zod'

export function requestFixture(
  schema: z.ZodType,
  values: Record<string, unknown>,
  field?: string,
): unknown {
  if (field && Object.hasOwn(values, field)) return schema.parse(values[field])
  if (schema instanceof z.ZodObject) {
    return schema.parse(
      Object.fromEntries(
        Object.entries(schema.shape).map(([name, child]) => [
          name,
          requestFixture(child, values, name),
        ]),
      ),
    )
  }

  for (const candidate of [
    undefined,
    null,
    '',
    'test-value',
    crypto.randomUUID(),
    1,
    0,
    false,
    [],
  ]) {
    const result = schema.safeParse(candidate)

    if (result.success) return result.data
  }

  if (schema instanceof z.ZodEnum) return schema.parse(schema.options[0])
  if (schema instanceof z.ZodUnion) {
    for (const option of schema.options) {
      if (option instanceof z.ZodType) {
        try {
          return requestFixture(option, values)
        } catch {
          continue
        }
      }
    }
  }

  throw new Error(`Cannot construct a valid request fixture for ${field ?? 'input'}`)
}
