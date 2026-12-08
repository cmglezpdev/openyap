import { Dictionary } from '@shared/dictionary/dictionary'
import type { DictionarySection } from '@shared/dictionary/dictionary'
import { expect, it } from 'vitest'
import { dictionaryQueue } from './save-queue'

const general = (words: string[]): DictionarySection[] => [
  { id: 'general', name: 'General', words },
]

it('rolls back only failed changes before replaying later section and word edits', async () => {
  const requests: DictionarySection[][] = []

  const replies: ((
    reply: { ok: true; dictionary: Dictionary } | { ok: false; error: string },
  ) => void)[] = []

  const errors: string[] = []

  const queue = dictionaryQueue({
    initial: Dictionary.of(general(['Original'])),
    save: (dictionary) => {
      requests.push([...dictionary.sections])

      return new Promise((resolve) => replies.push(resolve))
    },
    onError: (error) => errors.push(error),
  })

  queue.change((dictionary) => dictionary.addSection('work', 'Work'))
  queue.change((dictionary) => dictionary.add('Second').dictionary)
  queue.change((dictionary) => dictionary.remove(['Original']))
  expect(queue.getSnapshot().words).toEqual(['Second'])
  expect(requests[0]).toEqual([...general(['Original']), { id: 'work', name: 'Work', words: [] }])
  replies[0]?.({ ok: false, error: 'Disk failed' })
  await Promise.resolve()
  expect(errors).toEqual(['Disk failed'])
  expect(requests[1]).toEqual(general(['Original', 'Second']))
  expect(queue.getSnapshot().sections).toEqual(general(['Second']))
  replies[1]?.({ ok: true, dictionary: Dictionary.of(general(['Original', 'Second'])) })
  await Promise.resolve()
  expect(requests[2]).toEqual(general(['Second']))
  replies[2]?.({ ok: true, dictionary: Dictionary.of(general(['Second'])) })
  await Promise.resolve()
  expect(queue.getSnapshot().sections).toEqual(general(['Second']))
})
