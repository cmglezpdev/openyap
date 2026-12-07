import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { expect, test } from 'vitest'
import { sessionId } from '@shared/session'
import type { NewUsageRecord } from '@shared/usage'
import { proxyUsageRow } from '@shared/usage.fixture'
import { openDatabase } from './database'
import { createHistory } from './history'
import { createUsage } from './usage'

const session = sessionId.parse(crypto.randomUUID())

const row: NewUsageRecord = {
  sessionId: session,
  kind: 'transcription',
  createdAt: '2026-10-01T12:00:00Z',
  provider: 'gateway',
  model: 'openai/whisper-1',
  text: 'Test words',
  elapsedMs: 100,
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
      id: session,
      seq: 1,
      startedAt: 1,
      stoppedAt: 1001,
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
      expect(migrated.prepare('PRAGMA user_version').get()?.user_version).toBe(3)
    } finally {
      migrated.close()
    }
  } finally {
    if (db.isOpen) db.close()

    rmSync(directory, { recursive: true, force: true })
  }
})

test('a row shaped like an old proxy row round trips with its null session, elapsed time and tokens', () => {
  const directory = mkdtempSync(join(tmpdir(), 'openyap-usage-proxy-'))
  const { db } = openDatabase(directory)

  try {
    const usage = createUsage(db)

    usage.record(proxyUsageRow)
    expect(usage.list()).toEqual([{ id: 1, ...proxyUsageRow, target: null }])
    db.close()

    const reopened = openDatabase(directory).db

    try {
      expect(createUsage(reopened).list()).toEqual([{ id: 1, ...proxyUsageRow, target: null }])
    } finally {
      reopened.close()
    }
  } finally {
    if (db.isOpen) db.close()

    rmSync(directory, { recursive: true, force: true })
  }
})

test('forSession reads only that session including cleanup and unknown measurements', () => {
  const directory = mkdtempSync(join(tmpdir(), 'openyap-usage-session-'))
  const { db } = openDatabase(directory)

  try {
    const usage = createUsage(db)
    const other = sessionId.parse(crypto.randomUUID())

    usage.record(row)
    usage.record({ ...row, sessionId: other, costUsd: 9 })
    usage.record({ ...row, sessionId: null })
    usage.record({ ...row, kind: 'cleanup', words: null, audioSeconds: null, costUsd: 0.004 })

    expect(usage.forSession(session)).toEqual([
      { id: 1, ...row },
      { id: 4, ...row, kind: 'cleanup', words: null, audioSeconds: null, costUsd: 0.004 },
    ])

    expect(usage.forSession(sessionId.parse(crypto.randomUUID()))).toEqual([])
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})

test('a row from a provider this version does not know still lists and reads back by session', () => {
  const directory = mkdtempSync(join(tmpdir(), 'openyap-usage-unknown-provider-'))
  const { db } = openDatabase(directory)

  try {
    const usage = createUsage(db)

    usage.record(row)

    db.prepare(
      `INSERT INTO usage (session_id, kind, created_at, provider, model, text, words)
      VALUES (?, 'cleanup', '2026-10-01T12:00:01Z', 'openrouter', 'openai/gpt-5-mini', 'Test words.', 2)`,
    ).run(session)

    expect(usage.list().map(({ provider, model }) => ({ provider, model }))).toEqual([
      { provider: 'openrouter', model: 'openai/gpt-5-mini' },
      { provider: 'gateway', model: 'openai/whisper-1' },
    ])

    expect(usage.forSession(session).map(({ provider }) => provider)).toEqual([
      'gateway',
      'openrouter',
    ])
  } finally {
    db.close()
    rmSync(directory, { recursive: true, force: true })
  }
})
