#!/usr/bin/env node
// Exhaustive check of the dictation pipeline. It runs the real createDictation, transition and createRecorder
// through every order of user actions, renderer messages and provider replies, up to a number of dictations.
// See SKILL.md for the properties, the bounds and how to read a failure.
import { execFileSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const repo = resolve(here, '../../..')
const coverage = JSON.parse(readFileSync(join(here, 'coverage.json'), 'utf8'))

// The covered files import each other without a file extension. Node needs the extension.
registerHooks({
  resolve(specifier, context, next) {
    let result
    try { result = next(specifier, context) } catch (error) {
      if (!specifier.startsWith('.')) throw error
      result = next(`${specifier}.ts`, context)
    }
    return result.url.endsWith('.ts') ? { ...result, format: 'module-typescript' } : result
  },
})

export const properties = {
  RetryAtEnd: 'A retried dictation takes a new sequence at the end without moving an in-flight paste.',
  RetryRefused: 'Retries of non-failed sessions and retries after close are refused without changing state.',
  RetrySource: 'Retry retains the original spoken time and audio, and text retries keep their paid text.',
  SpokenOrder: 'A dictation is pasted only after every earlier dictation has been pasted, cancelled or failed.',
  OnePasteAtATime: 'A paste starts only after the previous paste has finished.',
  PasteOnce: 'A dictation has at most one successful paste, with no overlapping paste of the same dictation.',
  OwnText: 'A dictation is pasted with its own cleaned text, or its own raw transcript when cleanup failed.',
  OwnAudio: 'A dictation is transcribed from its own recording once per audio attempt, and never after cancellation.',
  NothingStuck: 'When every provider, paste and save has answered, no dictation is left half way and quitting does not hang.',
  PillStaysUsable: 'Clicking the pill always starts a recording when none is running, or stops the one that is.',
  NoPasteAfterClose: 'No new paste starts after the app begins to quit.',
  NoInternalError: 'The pipeline never throws and never rejects its own event.',
}

const terminal = new Set(['delivered', 'cancelled', 'failed'])
let current = null
process.on('unhandledRejection', error => {
  current?.violate('NoInternalError', `an unhandled rejection: ${error instanceof Error ? error.message : String(error)}`)
})
const drain = () => new Promise(done => { setImmediate(done) })

function createWorld(modules) {
  const world = {
    violations: [],
    pending: [],
    calls: { focus: {}, save: {}, transcribe: {}, clean: {}, deliver: {} },
    commands: {},
    ids: [],
    cleanup: {},
    successes: {},
    retries: {},
    audioRetries: {},
    cleanRetries: {},
    transcripts: {},
    sources: {},
    closed: false,
    closeSettled: false,
    violate(property, detail) {
      if (!world.violations.some(item => item.property === property)) world.violations.push({ property, detail })
    },
  }
  const sessions = () => dictation.getState().sessions
  const seqOf = id => world.ids.indexOf(id) + 1
  const bySeq = seq => sessions().find(session => session.id === world.ids[seq - 1])
  function defer(kind, seq) {
    world.calls[kind][seq] = (world.calls[kind][seq] ?? 0) + 1
    const op = { kind, seq }
    const promise = new Promise((resolve, reject) => { Object.assign(op, { resolve, reject }) })
    world.pending.push(op)
    return promise
  }
  const dictation = modules.dictation.createDictation({
    yieldFocus() {
      const session = sessions().find(session => session.state === 'delivering')
      return defer('focus', seqOf(session.id))
    },
    transcribe({ sessionId, audioPath }) {
      const seq = seqOf(sessionId)
      const state = bySeq(seq)?.state
      if (state !== 'transcribing') world.violate('OwnAudio', `dictation ${seq} was sent to the transcriber while ${state}`)
      if (audioPath !== `audio-${seq}`) world.violate('OwnAudio', `dictation ${seq} was transcribed from ${audioPath}`)
      if ((world.calls.transcribe[seq] ?? 0) >= 1 + (world.audioRetries[seq] ?? 0)) world.violate('OwnAudio', `dictation ${seq} was transcribed more than once per audio attempt`)
      return defer('transcribe', seq)
    },
    clean({ sessionId, rawText }) {
      const seq = seqOf(sessionId)
      if (rawText !== `raw-${seq}`) world.violate('OwnText', `dictation ${seq} was cleaned from the text "${rawText}"`)
      if ((world.calls.clean[seq] ?? 0) >= 1 + (world.cleanRetries[seq] ?? 0)) world.violate('OwnText', `dictation ${seq} was cleaned twice`)
      return defer('clean', seq)
    },
    deliver({ sessionId, finalText }) {
      const seq = seqOf(sessionId)
      const blocking = sessions().filter(session => session.seq < bySeq(seq)?.seq && !terminal.has(session.state))
      if (blocking.length) world.violate('SpokenOrder', `dictation ${seq} was pasted while dictation ${blocking[0].seq} was still ${blocking[0].state}`)
      const inFlight = world.pending.find(op => op.kind === 'deliver')
      if (inFlight) world.violate('OnePasteAtATime', `the paste of dictation ${seq} started while the paste of dictation ${inFlight.seq} was running`)
      if (world.successes[seq] || world.pending.some(op => op.kind === 'deliver' && op.seq === seq)) world.violate('PasteOnce', `dictation ${seq} was pasted again after success or while its paste was in flight`)
      const expected = world.cleanup[seq] === 'ok' ? `clean-${seq}` : `raw-${seq}`
      if (finalText !== expected) world.violate('OwnText', `dictation ${seq} was pasted as "${finalText}", expected "${expected}"`)
      if (world.closed) world.violate('NoPasteAfterClose', `the paste of dictation ${seq} started after the app began to quit`)
      return defer('deliver', seq)
    },
  })
  dictation.subscribe(state => {
    for (const session of state.sessions) if (!world.ids.includes(session.id)) world.ids.push(session.id)
  })
  const recorder = modules.recorder.createRecorder({
    dictation,
    sendCommand(command) { (world.commands[seqOf(command.id)] ??= []).push(command.type) },
    saveAudio(input) {
      const seq = seqOf(input.id)
      if (input.audio.length !== 1 || input.audio[0] !== seq) world.violate('OwnAudio', `the recording saved for dictation ${seq} was not its own audio`)
      return defer('save', seq)
    },
    reportError() {},
  })
  const lastCommand = seq => world.commands[seq]?.at(-1)
  const recording = () => sessions().find(session => session.state === 'recording')
  // The recorder waits for the pill renderer after it sends a stop command and before the audio save starts.
  const awaitingRenderer = () => { const now = recording(); return Boolean(now && lastCommand(seqOf(now.id)) === 'stop' && !world.calls.save[seqOf(now.id)]) }

  world.sessions = sessions
  world.enabled = (limit, retryLimit) => {
    const actions = []
    const now = recording()
    if (now || sessions().length < limit) actions.push({ type: 'toggle' })
    if (now) actions.push({ type: 'cancel' })
    for (let seq = 1; seq <= world.ids.length; seq++) {
      actions.push({ type: 'captureFinished', seq }, { type: 'captureFailed', seq })
      const session = bySeq(seq)
      if (session?.state === 'failed' && !world.retries[seq] && Object.keys(world.retries).length < retryLimit) {
        actions.push({ type: 'retry', seq, from: 'audio' })
        if (world.transcripts[seq]) actions.push({ type: 'retry', seq, from: 'transcript' })
        if (session.step === 'delivering') actions.push({ type: 'retry', seq, from: 'text' })
      }
      if (world.sources[seq]) actions.push({ type: 'retry', seq, from: world.sources[seq].from })
    }
    for (const op of world.pending) {
      actions.push({ type: 'resolve', kind: op.kind, seq: op.seq })
      if (op.kind === 'transcribe' || op.kind === 'clean') actions.push({ type: 'empty', kind: op.kind, seq: op.seq })
      actions.push({ type: 'reject', kind: op.kind, seq: op.seq })
    }
    if (!world.closed) actions.push({ type: 'close' })
    return actions
  }
  world.apply = async action => {
    current = world
    const before = recording()
    const waiting = awaitingRenderer() || world.pending.some(op => op.kind === 'save')
    const stopsBefore = before ? (world.commands[seqOf(before.id)] ?? []).filter(type => type === 'stop').length : 0
    try {
      if (action.type === 'toggle') recorder.toggle()
      else if (action.type === 'cancel') recorder.cancel()
      else if (action.type === 'captureFinished') void recorder.captureFinished({ id: world.ids[action.seq - 1], audio: Uint8Array.of(action.seq) })
      else if (action.type === 'captureFailed') recorder.captureFailed({ id: world.ids[action.seq - 1], error: 'capture failed' })
      else if (action.type === 'retry') {
        const previous = bySeq(action.seq)
        const source = world.sources[action.seq] ?? (action.from === 'text'
          ? { id: previous.id, startedAt: previous.startedAt, audioPath: previous.audioPath, from: 'text', rawText: previous.rawText, finalText: previous.finalText, cleanupError: previous.cleanupError }
          : { id: previous.id, startedAt: previous.startedAt, audioPath: previous.audioPath, ...(action.from === 'transcript' ? { from: 'transcript', rawText: world.transcripts[action.seq] } : { from: 'audio' }) })
        const beforeState = dictation.getState()
        const inFlight = sessions().find(session => session.state === 'delivering')
        const expected = !world.closed && previous.state === 'failed' && !world.retries[action.seq]
        if (expected) {
          world.retries[action.seq] = 1
          world.sources[action.seq] = source
          if (source.from === 'audio') world.audioRetries[action.seq] = 1
          if (source.from !== 'text') world.cleanRetries[action.seq] = 1
        }
        // Once the one allowed retry fails, do not offer another successful retry.
        if (!world.closed && previous.state === 'failed' && !expected) return
        const result = dictation.retry(source)
        if (result.ok !== expected || (!expected && dictation.getState() !== beforeState)) world.violate('RetryRefused', `dictation ${action.seq} retry was incorrectly accepted or changed state`)
        if (expected) {
          const after = bySeq(action.seq)
          if (after?.seq !== beforeState.nextSeq || dictation.getState().nextSeq !== beforeState.nextSeq + 1 || (inFlight && sessions().find(session => session.id === inFlight.id) !== inFlight)) world.violate('RetryAtEnd', `dictation ${action.seq} retry did not join the end or moved the in-flight paste`)
          if (after?.startedAt !== source.startedAt || after?.audioPath !== source.audioPath || (source.from === 'transcript' && (after.state !== 'cleaning' || after.rawText !== source.rawText)) || (source.from === 'text' && (after.rawText !== source.rawText || after.finalText !== source.finalText || after.cleanupError !== source.cleanupError))) world.violate('RetrySource', `dictation ${action.seq} retry lost its source`)
        }
      }
      else if (action.type === 'close') { world.closed = true; void dictation.close().then(() => { world.closeSettled = true }) }
      else {
        const op = world.pending.find(item => item.kind === action.kind && item.seq === action.seq)
        world.pending.splice(world.pending.indexOf(op), 1)
        if (action.kind === 'deliver' && action.type === 'resolve') world.successes[action.seq] = (world.successes[action.seq] ?? 0) + 1
        if (action.kind === 'clean') world.cleanup[action.seq] = action.type === 'resolve' ? 'ok' : 'failed'
        if (action.kind === 'transcribe' && action.type === 'resolve') world.transcripts[action.seq] = `raw-${action.seq}`
        if (action.type === 'reject') op.reject(new Error(`${action.kind} failed`))
        else if (action.type === 'empty') op.resolve('  ')
        else op.resolve({ focus: undefined, save: `audio-${action.seq}`, transcribe: `raw-${action.seq}`, clean: `clean-${action.seq}`, deliver: { bundleId: 'check', appName: 'Check', windowTitle: null, project: null } }[action.kind])
      }
    } catch (error) { world.violate('NoInternalError', `${action.type} threw: ${error instanceof Error ? error.message : String(error)}`) }
    await drain()
    if (action.type === 'toggle') {
      const after = recording()
      if (!before && !after) world.violate('PillStaysUsable', 'a click on the pill with no recording running did not start one')
      if (before && !waiting && lastCommand(seqOf(before.id)) === 'start' && after) world.violate('PillStaysUsable', `a click on the pill did not stop the recording of dictation ${before.seq}`)
      if (before && stopsBefore === 0 && !after && lastCommand(seqOf(before.id)) !== 'stop') world.violate('PillStaysUsable', `a click on the pill dropped the recording of dictation ${before.seq}`)
    }
    for (const session of sessions()) {
      if (session.state === 'recording' && lastCommand(seqOf(session.id)) === 'cancel') world.violate('PillStaysUsable', `dictation ${session.seq} is still recording after its capture was cancelled, so the pill cannot start another`)
    }
    if (world.closed && !world.closeSettled && !sessions().some(session => session.state === 'delivering')) world.violate('NothingStuck', 'the app began to quit, no paste is running, and quitting still waits')
    if (world.pending.length === 0 && !awaitingRenderer()) {
      for (const session of sessions()) {
        if (terminal.has(session.state) || (session.state === 'recording' && lastCommand(seqOf(session.id)) === 'start')) continue
        if (session.state === 'ready' && (world.closed || sessions().some(earlier => earlier.seq < session.seq && earlier.state === 'recording' && lastCommand(seqOf(earlier.id)) === 'start'))) continue
        world.violate('NothingStuck', `dictation ${session.seq} is left in ${session.state} with nothing more to wait for`)
      }
    }
    current = null
  }
  world.key = () => JSON.stringify([
    sessions().map(session => [seqOf(session.id), session.seq, session.state, session.rawText, session.finalText, session.audioPath, Boolean(session.cleanupError)]),
    world.commands, world.calls, world.cleanup, world.successes, world.retries, world.audioRetries, world.cleanRetries, world.transcripts, Object.entries(world.sources).map(([seq, source]) => [seq, source.from, source.rawText, source.finalText, source.cleanupError]), world.closed, world.closeSettled,
    world.pending.map(op => `${op.kind}${op.seq}`).sort(),
  ])
  world.summary = () => sessions().map(session => `${session.seq}:${session.state}`).join(' ') || 'no dictations'
  return world
}

const words = {
  retry: a => `The user retries dictation ${a.seq} from ${a.from}.`,
  toggle: () => 'The user clicks the pill.',
  cancel: () => 'The user cancels the recording.',
  captureFinished: a => `The pill window sends the finished audio of dictation ${a.seq}.`,
  captureFailed: a => `The pill window reports that the capture of dictation ${a.seq} failed.`,
  close: () => 'The app begins to quit.',
  resolve: a => ({ focus: `OpenYap hands back focus for dictation ${a.seq}.`, save: `The audio of dictation ${a.seq} is saved.`, transcribe: `The provider returns the transcript of dictation ${a.seq}.`, clean: `The provider returns the cleaned text of dictation ${a.seq}.`, deliver: `The paste of dictation ${a.seq} finishes.` })[a.kind],
  empty: a => a.kind === 'transcribe' ? `The provider returns an empty transcript for dictation ${a.seq}.` : `The provider returns an empty cleanup for dictation ${a.seq}.`,
  reject: a => ({ focus: `Handing back focus for dictation ${a.seq} fails.`, save: `Saving the audio of dictation ${a.seq} fails.`, transcribe: `Transcribing dictation ${a.seq} fails.`, clean: `Cleaning up dictation ${a.seq} fails.`, deliver: `The paste of dictation ${a.seq} fails.` })[a.kind],
}

async function replay(modules, path) {
  const world = createWorld(modules)
  const trace = []
  for (const action of path) {
    await world.apply(action)
    trace.push(`${words[action.type](action)}  [${world.summary()}]`)
  }
  return { world, trace }
}

// Breadth first, so the first path that breaks a property is a shortest one.
// A correct pipeline needs at most 8 steps per dictation. The depth bound only stops broken variants that never settle.
export async function explore(modules, { limit, retries }, until = null) {
  const maxDepth = 24 * limit + 2
  let truncated = false
  const seen = new Set()
  const found = new Map()
  let queue = [[]]
  let states = 0
  while (queue.length) {
    const next = []
    for (const path of queue) {
      const { world, trace } = await replay(modules, path)
      if (world.violations.length) {
        for (const violation of world.violations) if (!found.has(violation.property)) found.set(violation.property, { ...violation, trace })
        if (until && found.has(until)) return { states, found, truncated }
        continue
      }
      const key = world.key()
      if (seen.has(key)) continue
      seen.add(key)
      states++
      if (path.length >= maxDepth) { truncated = true; continue }
      for (const action of world.enabled(limit, retries)) next.push([...path, action])
    }
    queue = next
  }
  return { states, found, truncated }
}

const files = { reducer: 'src/main/dictation/reducer.ts', dictation: 'src/main/dictation/dictation.ts', recorder: 'src/main/dictation/recorder.ts' }
async function load(root) {
  const modules = {}
  for (const [name, file] of Object.entries(files)) modules[name] = await import(pathToFileURL(join(root, file)).href)
  return modules
}

// Each mutant breaks one line of the real code. The check must report the named property for it.
export const mutants = [
  { property: 'NoPasteAfterClose', file: 'dictation', what: 'a retried paste starts after quitting during the focus wait',
    from: "        if (closed) throw new Error('OpenYap is closing')\n", to: '' },
  { property: 'RetryAtEnd', file: 'reducer', what: 'retry reuses the failed sequence instead of joining the end',
    from: 'audioPath: source.audioPath, seq: state.nextSeq', to: 'audioPath: source.audioPath, seq: previous?.seq ?? state.nextSeq' },
  { property: 'RetryRefused', file: 'dictation', what: 'retry accepts requests after close',
    from: "      if (closed) return { ok: false, reason: 'not-retryable' }\n", to: '' },
  { property: 'RetrySource', file: 'reducer', what: 'retry loses the original spoken time',
    from: 'startedAt: source.startedAt, audioPath:', to: 'startedAt: -1, audioPath:' },
  { property: 'RetrySource', file: 'reducer', what: 'a retry from the transcript loses the transcript already paid for',
    from: "state: 'cleaning', rawText: source.rawText }", to: "state: 'cleaning', rawText: '' }" },
  { property: 'NothingStuck', file: 'dictation', what: 'a retry from the transcript never starts cleanup',
    from: "      if (source.from === 'transcript') void cleanUp(source.id, source.rawText)\n", to: '' },

  { property: 'SpokenOrder', file: 'reducer', what: 'a dictation still being transcribed or cleaned no longer holds back later ones',
    from: "      case 'recording':\n      case 'transcribing':\n      case 'cleaning':\n      case 'delivering':\n        return null",
    to: "      case 'transcribing':\n      case 'cleaning':\n        continue\n      case 'recording':\n      case 'delivering':\n        return null" },
  { property: 'OnePasteAtATime', file: 'reducer', what: 'a paste in flight no longer holds back the next dictation',
    from: "      case 'recording':\n      case 'transcribing':\n      case 'cleaning':\n      case 'delivering':\n        return null",
    to: "      case 'delivering':\n        continue\n      case 'recording':\n      case 'transcribing':\n      case 'cleaning':\n        return null" },
  { property: 'PasteOnce', file: 'dictation', what: 'a dictation is not marked as delivering before its paste starts',
    from: "      dispatch({ type: 'deliveryStarted', id: next.id })\n", to: '' },
  { property: 'OwnText', file: 'dictation', what: 'a successful cleanup is thrown away and the raw transcript is kept',
    from: "dispatch({ type: 'cleaned', id, finalText, cleanupError: null })", to: "dispatch({ type: 'cleaned', id, finalText: rawText, cleanupError: null })" },
  { property: 'OwnAudio', file: 'recorder', what: 'a late audio save is no longer checked against the current recording',
    from: "        if (phase.type !== 'stopping' || phase.id !== input.id) return\n", to: '' },
  { property: 'OwnAudio', file: 'recorder', what: 'the recording is emptied before it is saved',
    from: 'await deps.saveAudio(input)', to: 'await deps.saveAudio({ ...input, audio: new Uint8Array(0) })' },
  { property: 'NothingStuck', file: 'dictation', what: 'a failed transcription is not recorded',
    from: "      if (!rawText.trim()) throw new Error('No speech detected')\n    } catch (error) {\n      dispatch({ type: 'failed', id, error: errorMessage(error) })\n      return",
    to: "      if (!rawText.trim()) throw new Error('No speech detected')\n    } catch (error) {\n      return" },
  { property: 'PillStaysUsable', file: 'recorder', what: 'the recorder does not return to idle after a failed capture',
    from: "    deps.dictation.cancel()\n    phase = { type: 'idle' }\n  }\n\n  function start(cue: StartCue = 'now')", to: "    deps.dictation.cancel()\n  }\n\n  function start(cue: StartCue = 'now')" },
  { property: 'NoPasteAfterClose', file: 'dictation', what: 'quitting no longer stops new pastes',
    from: 'const next = closed ? null : nextDeliverable(state)', to: 'const next = nextDeliverable(state)' },
  { property: 'NoInternalError', file: 'reducer', what: 'the reducer rejects a failure while transcribing',
    from: "      if (event.type === 'failed') {\n        return { ...session, state: 'failed', step: 'transcribing', error: event.error }\n      }\n", to: '' },
]

function report(found) {
  for (const [property, violation] of found) {
    console.log(`\nBROKEN  ${property}: ${properties[property]}`)
    console.log(`What happened: ${violation.detail}.`)
    console.log('Shortest sequence of steps (dictation states after each step in brackets):')
    violation.trace.forEach((line, index) => { console.log(`  ${index + 1}. ${line}`) })
  }
}

function staleness() {
  try {
    const changed = execFileSync('git', ['-C', repo, 'diff', '--name-only', coverage.syncCommit, '--', ...coverage.covered], { encoding: 'utf8' }).trim()
    return changed ? changed.split('\n') : []
  } catch { return null }
}

async function main() {
  const args = process.argv.slice(2)
  const option = (name, fallback) => args.includes(name) ? Number(args[args.indexOf(name) + 1]) : fallback
  // Retries multiply the orders. The default runs three dictations without retries, then two that can each be retried once.
  const runs = args.includes('--sessions') || args.includes('--retries')
    ? [{ limit: option('--sessions', 3), retries: option('--retries', 0) }]
    : [{ limit: 3, retries: 0 }, { limit: 2, retries: 2 }]
  if (args.includes('--mutants')) {
    let survived = 0
    for (const mutant of mutants) {
      const root = mkdtempSync(join(tmpdir(), 'openyap-mutant-'))
      try {
        for (const file of Object.values(files)) cpSync(join(repo, file), join(root, file))
        const path = join(root, files[mutant.file])
        const source = readFileSync(path, 'utf8')
        if (!source.includes(mutant.from)) {
          survived++
          console.log(`STALE   ${mutant.property}: the line this mutant edits is gone from ${files[mutant.file]}. Update the mutant in check.mjs.`)
          continue
        }
        writeFileSync(path, source.replace(mutant.from, mutant.to))
        const { found } = await explore(await load(root), { limit: 2, retries: 2 }, mutant.property)
        if (found.has(mutant.property)) console.log(`CAUGHT  ${mutant.property}: ${mutant.what} (${files[mutant.file]})`)
        else { survived++; console.log(`MISSED  ${mutant.property}: ${mutant.what} (${files[mutant.file]}). Reported instead: ${[...found.keys()].join(', ') || 'nothing'}`) }
      } finally { rmSync(root, { recursive: true, force: true }) }
    }
    console.log(survived ? `\nFAIL: ${survived} of ${mutants.length} broken variants were not caught.` : `\nPASS: all ${mutants.length} broken variants were caught.`)
    process.exitCode = survived ? 1 : 0
    return
  }
  const changed = staleness()
  if (changed === null) console.log(`Coverage: could not compare with sync commit ${coverage.syncCommit}.`)
  else if (changed.length) console.log(`Coverage: changed since sync commit ${coverage.syncCommit}: ${changed.join(', ')}. Read "When the covered code changed" in SKILL.md.`)
  else console.log(`Coverage: covered files match sync commit ${coverage.syncCommit}.`)
  for (const run of runs) {
    const started = Date.now()
    const { states, found, truncated } = await explore(await load(repo), run)
    report(found)
    if (truncated) {
      console.log('\nFAIL: some sequences were longer than the depth bound, so the search did not finish. The pipeline no longer settles in a bounded number of steps, or the bound in explore() is too small.')
      process.exitCode = 1
      return
    }
    console.log(`\n${found.size ? 'FAIL' : 'PASS'}: ${Object.keys(properties).length - found.size} of ${Object.keys(properties).length} properties hold in every order of steps for up to ${run.limit} dictations and ${run.retries} retries (${states} states, ${((Date.now() - started) / 1000).toFixed(1)} s).`)
    if (found.size) process.exitCode = 1
  }
}

await main()
