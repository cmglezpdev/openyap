import { expect, test } from 'vitest'
import { arrange, catalogModel, labsOf, typedId, unlisted, visibleLabs } from './catalog'
import type { Filter } from './catalog'

const model = (id: string, name: string, releasedAt: string, perMinute: number | null = null) =>
  catalogModel({
    ...unlisted(id),
    name,
    lab: id.split('/')[0] ?? null,
    releasedAt,
    role: 'transcription',
    price: { inputPerMillion: null, outputPerMillion: null, perMinute },
  })

const models = [
  model('openai/whisper-1', 'Whisper', '2022-09-01T00:00:00.000Z', 0.006),
  model('mistral/voxtral', 'Voxtral', '2026-10-01T00:00:00.000Z', 0.003),
  model('openai/gpt-4o-transcribe', 'GPT-4o Transcribe', '2024-03-01T00:00:00.000Z'),
]

const filter = (patch: Partial<Filter>): Filter => ({
  query: '',
  labs: [],
  sort: 'price',
  ...patch,
})

const options = {
  role: 'transcription',
  month: null,
  firstLab: null,
  unknownRoles: false,
} as const

const ids = (list: ReturnType<typeof arrange>) =>
  list.map((group) => [group.label, group.models.map(({ id }) => id.split('/').at(-1))])

test('models sort by price, date and name, with unpriced models last', () => {
  expect(ids(arrange(models, filter({}), options))).toEqual([
    [null, ['voxtral', 'whisper-1', 'gpt-4o-transcribe']],
  ])

  expect(ids(arrange(models, filter({ sort: 'new' }), options))).toEqual([
    [null, ['voxtral', 'gpt-4o-transcribe', 'whisper-1']],
  ])

  expect(ids(arrange(models, filter({ sort: 'name' }), options))).toEqual([
    [null, ['gpt-4o-transcribe', 'voxtral', 'whisper-1']],
  ])
})

test('every word of the search must be in the name, the id or the lab', () => {
  expect(ids(arrange(models, filter({ query: ' OPENAI trans ' }), options))).toEqual([
    [null, ['gpt-4o-transcribe']],
  ])

  expect(arrange(models, filter({ query: 'openai voxtral' }), options)).toEqual([])

  expect(ids(arrange(models, filter({ labs: ['mistral'] }), options))).toEqual([
    [null, ['voxtral']],
  ])
})

test('a long list groups by lab, with the lab in use first, and a search joins the groups', () => {
  const long = [
    ...models,
    ...Array.from({ length: 15 }, (_, index) =>
      model(`anthropic/m${index}`, `M ${index}`, '2026-01-01T00:00:00.000Z'),
    ),
  ]

  const groups = arrange(long, filter({ sort: 'lab' }), { ...options, firstLab: 'openai' })

  expect(groups.map((group) => [group.label, group.models.length])).toEqual([
    ['OpenAI', 2],
    ['Anthropic', 15],
    ['Mistral', 1],
  ])

  expect(
    arrange(long, filter({ sort: 'lab', query: 'm' }), options).map(({ label }) => label),
  ).toEqual([null])
})

test('a server without roles shows the ids that fit the role first', () => {
  const server = ['llama-3.3-70b', 'whisper-large-v3'].map(unlisted)

  expect(
    ids(arrange(server, filter({ sort: 'name' }), { ...options, unknownRoles: true })),
  ).toEqual([
    ['Looks like speech to text', ['whisper-large-v3']],
    ['Other ids from this server', ['llama-3.3-70b']],
  ])

  expect(
    ids(
      arrange(server, filter({ sort: 'name' }), {
        ...options,
        role: 'cleanup',
        unknownRoles: true,
      }),
    ),
  ).toEqual([
    ['Looks like text', ['llama-3.3-70b']],
    ['Other ids from this server', ['whisper-large-v3']],
  ])
})

test('the labs that fit are the largest ones and the pressed ones, in the order of the list', () => {
  const labs = labsOf(models)

  expect(labs.map(({ name, count }) => [name, count])).toEqual([
    ['Mistral', 1],
    ['OpenAI', 2],
  ])

  expect(visibleLabs(labs, [], 1).map(({ id }) => id)).toEqual(['openai'])
  expect(visibleLabs(labs, ['mistral'], 1).map(({ id }) => id)).toEqual(['mistral'])
})

test('a typed id is offered only when it can be an id that the list lacks', () => {
  expect(typedId(' my-model ', models)).toBe('my-model')
  expect(typedId('openai/whisper-1', models)).toBeNull()
  expect(typedId('two words', models)).toBeNull()
  expect(typedId('ab', models)).toBeNull()
})
