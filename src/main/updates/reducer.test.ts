import { expect, test } from 'vitest'
import { updateStateSchema } from '@shared/update'
import type { UpdateState } from '@shared/update'
import {
  noPublishedRelease,
  releasesSince,
  updateErrorMessage,
  updateTransition as next,
} from './reducer'

const notes = (version: string) => ({
  version,
  date: '2026-12-17',
  sections: [{ title: 'Features', items: [`Updates in ${version}`] }],
})

const release = { version: '0.0.2', changelog: [notes('0.0.2')] }
const available: UpdateState = { kind: 'available', release }

test('checks find nothing, a release, or a retryable error and ignore overlapping manual checks', () => {
  const checking = next({ kind: 'idle', checkedAt: null }, { type: 'check' })

  expect(checking).toEqual({ kind: 'checking' })
  expect(next(checking, { type: 'check' })).toBe(checking)

  expect(next(checking, { type: 'notAvailable', checkedAt: 100 })).toEqual({
    kind: 'idle',
    checkedAt: 100,
  })

  expect(next(checking, { type: 'available', release })).toEqual(available)

  const error = next(checking, { type: 'failed', message: 'Offline' })

  expect(error).toEqual({ kind: 'error', message: 'Offline', retry: 'check' })
  expect(next(error, { type: 'check' })).toEqual(checking)
})

test('download progress and retry retain the release and ignore late or unrelated events', () => {
  const downloading = next(available, { type: 'install', busy: false })

  expect(downloading).toEqual({ kind: 'downloading', release, received: 0, total: 0 })

  expect(next(downloading, { type: 'progress', received: 5, total: 10 })).toEqual({
    ...downloading,
    received: 5,
    total: 10,
  })

  expect(next(downloading, { type: 'check' })).toBe(downloading)
  expect(next(downloading, { type: 'install', busy: false })).toBe(downloading)

  const error = next(downloading, { type: 'failed', message: 'Signature rejected' })

  expect(error).toEqual({
    kind: 'error',
    message: 'Signature rejected',
    retry: 'download',
    release,
  })

  expect(updateStateSchema.parse(error)).toEqual(error)
  expect(next(error, { type: 'downloaded', busy: false })).toBe(error)
  expect(next(error, { type: 'install', busy: false })).toEqual(downloading)
})

test('install waits for all recording and processing sessions before downloading', () => {
  const waiting = next(available, { type: 'install', busy: true })

  expect(waiting).toEqual({ kind: 'waiting', release, stage: 'download' })
  expect(next(waiting, { type: 'check' })).toBe(waiting)

  const downloading = next(waiting, { type: 'dictationIdle' })

  expect(downloading).toEqual({ kind: 'downloading', release, received: 0, total: 0 })

  expect(next(downloading, { type: 'downloaded', busy: false })).toEqual({
    kind: 'installing',
    release,
  })
})

test('a dictation begun during download defers shutdown without downloading twice', () => {
  const downloading = next(available, { type: 'install', busy: false })
  const waiting = next(downloading, { type: 'downloaded', busy: true })

  expect(waiting).toEqual({ kind: 'waiting', release, stage: 'install' })
  expect(next(waiting, { type: 'dictationIdle' })).toEqual({ kind: 'installing', release })
})

test.each(['development', 'read-only-location'] as const)(
  'unsupported %s never checks or installs',
  (reason) => {
    const state: UpdateState = { kind: 'unsupported', reason }

    expect(next(state, { type: 'check' })).toBe(state)
    expect(next(state, { type: 'install', busy: false })).toBe(state)
  },
)

test('the release offers only the notes after the installed version', () => {
  const changelog = [notes('0.8.3'), notes('0.8.2'), notes('0.8.1'), notes('0.8.0')]

  expect(releasesSince(changelog, '0.8.1')).toEqual([notes('0.8.3'), notes('0.8.2')])
  expect(releasesSince(changelog, '0.8.3')).toEqual([])
  // An installed version the changelog does not list, such as a test build, keeps every release.
  expect(releasesSince(changelog, '0.7.9')).toEqual(changelog)
  expect(releasesSince([], '0.8.1')).toEqual([])
})

test('update errors become one short line', () => {
  const httpError = new Error(
    'Cannot find channel "latest-mac.yml" update info: HttpError: 503 "method: GET url: https://github.com/x"\n\nHeaders: { "set-cookie": "secret" }',
  )

  expect(updateErrorMessage(httpError)).toBe('The update server answered 503.')

  expect(updateErrorMessage(new Error('net::ERR_INTERNET_DISCONNECTED'))).toBe(
    "Couldn't reach the update server.",
  )

  expect(updateErrorMessage(new Error('Code signature did not pass validation: code failed'))).toBe(
    "The update isn't signed by OpenYap.",
  )

  expect(updateErrorMessage(new Error('sha512 checksum mismatch, expected a, got b'))).toBe(
    'The download was damaged.',
  )

  expect(updateErrorMessage(new Error(`Offline\n${'x'.repeat(200)}`))).toBe('Offline')
  expect(updateErrorMessage('x'.repeat(200))).toHaveLength(120)
})

test('only a missing channel file means no release is published', () => {
  expect(
    noPublishedRelease(
      Object.assign(new Error('404'), { code: 'ERR_UPDATER_CHANNEL_FILE_NOT_FOUND' }),
    ),
  ).toBe(true)

  expect(noPublishedRelease(new Error('404'))).toBe(false)
  expect(noPublishedRelease(null)).toBe(false)
})

test.each(['', '\nMore details', '  \r\nMore details'])(
  'empty first error lines have a generic message: %j',
  (message) => {
    expect(updateErrorMessage(new Error(message))).toBe('Something went wrong.')
    expect(updateErrorMessage(message)).toBe('Something went wrong.')
  },
)
