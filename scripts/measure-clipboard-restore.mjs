import assert from 'node:assert/strict'
import { harness, rawHelper, wait } from './paste-harness.mjs'

let h
let helper
let failures = 0

const results = new Map(
  [0, 10, 20, 40, 60, 80].map((delay) => [delay, { passed: 0, failed: 0, effectiveMs: [] }]),
)

try {
  h = await harness('textedit')
  helper = rawHelper()

  console.log(
    'Six candidate waits after helper reply, five interleaved rounds each. Every attempt writes a unique token, posts real Command+V, restores the marker, and reads TextEdit through AX.',
  )

  console.log(
    'effectiveMs uses process.hrtime.bigint in the runner at stdout reply and in Electron just before the restore write. It includes timer and Playwright IPC overhead.',
  )

  for (let round = 0; round < 5; round++)
    for (const [delay, result] of results) {
      const token = `Restore-${round}-${delay}\n`

      await h.app.evaluate(({ clipboard }, text) => clipboard.writeText(text), token)
      await h.focus()

      const reply = await helper.paste(token)

      assert.equal(reply.result.bundleId, h.target.bundleId, 'Paste reached a different app')
      assert.equal(reply.result.windowTitle, h.target.title, 'Paste reached a different window')
      await wait(delay)

      const restoreAt = await h.app.evaluate(async ({ clipboard }, marker) => {
        const at = process.hrtime.bigint().toString()

        await clipboard.writeText(marker)

        return at
      }, h.marker)

      const effective = Number(BigInt(restoreAt) - reply.replyAt) / 1e6

      result.effectiveMs.push(effective)
      await wait(100)

      const document = await h.read()
      const passed = document.text.endsWith(token)

      if (!passed)
        console.log(
          `Mismatch: ${JSON.stringify({ target: reply.result, tail: document.text.slice(-120), expectedSuffix: token })}`,
        )

      result[passed ? 'passed' : 'failed']++

      console.log(
        `wait=${delay} ms round=${round + 1}, effective=${effective.toFixed(3)} ms: ${passed ? 'PASS' : 'FAIL'}`,
      )
    }

  for (const [delay, result] of results) console.log(JSON.stringify({ delayMs: delay, ...result }))
  if (results.get(80).failed > 0) throw new Error('80 ms restore candidate lost a paste')

  console.log(`Clipboard marker preserved: ${(await h.clipboard()) === h.marker}`)
} catch (error) {
  failures++
  process.exitCode = 1
  console.error(error.stack ?? String(error))
} finally {
  console.log(`Setup/run errors: ${failures}`)
  helper?.close()
  if (h) await h.close()
}
