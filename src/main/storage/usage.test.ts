import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { sessionId } from '@shared/session'
import type { NewUsageRecord } from '@shared/usage'
import { openDatabase } from './database'
import { createHistory } from './history'
import { createUsage } from './usage'

const row: NewUsageRecord = {
  sessionId: sessionId.parse(crypto.randomUUID()),
  kind: 'transcription',
  createdAt: '2026-10-01T12:00:00Z',
  provider: 'gateway',
  model: 'openai/whisper-1',
  latencyMs: 100,
  audioSeconds: 60,
  inputTokens: null,
  outputTokens: null,
  costUsd: null,
  words: 2,
}

test('usage round trips unknown and zero costs, survives restart, and joins only the public target fields', () => {
  const directory = mkdtempSync(join(tmpdir(), 'openyap-usage-'))
  const { db } = openDatabase(directory)

  try {
    const usage = createUsage(db)
    let changes = 0

    const off = usage.subscribe(() => {
      changes++
    })

    usage.record(row)
    usage.record({ ...row, costUsd: 0 })
    off()
    usage.record({ ...row, costUsd: 0.03 })
    expect(changes).toBe(2)
    expect(usage.list().map((entry) => entry.costUsd)).toEqual([0.03, 0, null])
    expect(usage.list()[0]?.target).toBeNull()

    createHistory(db).record({
      id: row.sessionId,
      seq: 1,
      startedAt: 1,
      state: 'delivered',
      audioPath: 'removed.webm',
      rawText: 'private dictation',
      finalText: 'Private dictation.',
      cleanupError: null,
      target: {
        bundleId: 'com.test',
        appName: 'Test',
        project: 'OpenYap',
        windowTitle: 'private title',
      },
    })

    const entries = usage.list()

    expect(entries[0]?.target).toEqual({
      bundleId: 'com.test',
      appName: 'Test',
      project: 'OpenYap',
    })

    expect(JSON.stringify(entries)).not.toContain('private')
    db.close()

    const reopened = openDatabase(directory).db

    try {
      expect(createUsage(reopened).list()).toEqual(entries)
    } finally {
      reopened.close()
    }
  } finally {
    if (db.isOpen) db.close()

    rmSync(directory, { recursive: true, force: true })
  }
})

test('migrates a P8 database without losing history', () => {
  const directory = mkdtempSync(join(tmpdir(), 'openyap-usage-migration-'))
  const { db } = openDatabase(directory)

  try {
    db.exec('DROP TABLE usage; PRAGMA user_version = 1')
    db.close()

    const migrated = openDatabase(directory).db

    try {
      createUsage(migrated).record(row)
      expect(createUsage(migrated).list()[0]?.costUsd).toBeNull()
      expect(migrated.prepare('PRAGMA user_version').get()?.user_version).toBe(2)
    } finally {
      migrated.close()
    }
  } finally {
    if (db.isOpen) db.close()

    rmSync(directory, { recursive: true, force: true })
  }
})
