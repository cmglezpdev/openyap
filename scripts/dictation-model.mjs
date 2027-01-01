import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'

export const properties = {
  SpokenOrder:
    'A dictation is pasted only after every earlier dictation has been pasted, cancelled or failed.',
  OnePasteAtATime: 'A paste starts only after the previous paste has finished.',
  PasteOnce: 'A dictation is pasted at most once.',
  OwnText:
    'A dictation is pasted with its own cleaned text, or its own raw transcript when cleanup failed.',
  OwnAudio:
    'A dictation is transcribed once, from its own recording, and never after it was cancelled.',
  NothingStuck:
    'When every provider, paste and save has answered, no dictation is left half way and quitting does not hang.',
  PillStaysUsable:
    'Clicking the pill always starts a recording when none is running, or stops the one that is.',
  NoPasteAfterClose: 'No new paste starts after the app begins to quit.',
  NoInternalError: 'The pipeline never throws and never rejects its own event.',
}

const batchSize = 64
const terminal = new Set(['delivered', 'cancelled', 'failed'])
let current = null
let rejected = false

function onUnhandledRejection(error) {
  rejected = true

  current?.violate(
    'NoInternalError',
    `an unhandled rejection: ${error instanceof Error ? error.message : String(error)}`,
  )
}

// Runs every queued microtask without a turn of the event loop, which costs far more than a step.
const drain = () =>
  new Promise((done) => {
    process.nextTick(done)
  })

// Node reports an unhandled rejection only after a turn of the event loop.
const turn = () =>
  new Promise((done) => {
    setImmediate(done)
  })

function createWorld(modules) {
  const world = {
    violations: [],
    pending: [],
    calls: { save: {}, transcribe: {}, clean: {}, deliver: {} },
    commands: {},
    ids: [],
    cleanup: {},
    closed: false,
    closeSettled: false,
    violate(property, detail) {
      if (!world.violations.some((item) => item.property === property))
        world.violations.push({ property, detail })
    },
  }

  const sessions = () => dictation.getState().sessions
  const seqOf = (id) => world.ids.indexOf(id) + 1
  const bySeq = (seq) => sessions().find((session) => session.seq === seq)

  function defer(kind, seq) {
    world.calls[kind][seq] = (world.calls[kind][seq] ?? 0) + 1

    const op = { kind, seq }

    const promise = new Promise((resolve, reject) => {
      Object.assign(op, { resolve, reject })
    })

    world.pending.push(op)

    return promise
  }

  const dictation = modules.dictation.createDictation({
    transcribe({ sessionId, audioPath, audio }) {
      const seq = seqOf(sessionId)
      const state = bySeq(seq)?.state

      if (state !== 'transcribing')
        world.violate('OwnAudio', `dictation ${seq} was sent to the transcriber while ${state}`)

      // A recording that could not be saved is transcribed from its audio in memory.
      const own =
        audioPath === null ? audio?.length === 1 && audio[0] === seq : audioPath === `audio-${seq}`

      if (!own) world.violate('OwnAudio', `dictation ${seq} was transcribed from ${audioPath}`)
      if (world.calls.transcribe[seq])
        world.violate('OwnAudio', `dictation ${seq} was transcribed twice`)

      return defer('transcribe', seq)
    },
    clean({ sessionId, rawText }) {
      const seq = seqOf(sessionId)

      if (rawText !== `raw-${seq}`)
        world.violate('OwnText', `dictation ${seq} was cleaned from the text "${rawText}"`)
      if (world.calls.clean[seq]) world.violate('OwnText', `dictation ${seq} was cleaned twice`)

      return defer('clean', seq)
    },
    deliver({ sessionId, finalText }) {
      const seq = seqOf(sessionId)

      const blocking = sessions().filter(
        (session) =>
          session.seq < seq && session.state !== 'keeping' && !terminal.has(session.state),
      )

      if (blocking.length)
        world.violate(
          'SpokenOrder',
          `dictation ${seq} was pasted while dictation ${blocking[0].seq} was still ${blocking[0].state}`,
        )

      const inFlight = world.pending.find((op) => op.kind === 'deliver')

      if (inFlight)
        world.violate(
          'OnePasteAtATime',
          `the paste of dictation ${seq} started while the paste of dictation ${inFlight.seq} was running`,
        )
      if (world.calls.deliver[seq]) world.violate('PasteOnce', `dictation ${seq} was pasted twice`)

      const expected = world.cleanup[seq] === 'ok' ? `clean-${seq}` : `raw-${seq}`

      if (finalText !== expected)
        world.violate(
          'OwnText',
          `dictation ${seq} was pasted as "${finalText}", expected "${expected}"`,
        )
      if (world.closed)
        world.violate(
          'NoPasteAfterClose',
          `the paste of dictation ${seq} started after the app began to quit`,
        )

      return defer('deliver', seq)
    },
  })

  dictation.subscribe((state) => {
    for (const session of state.sessions)
      if (!world.ids.includes(session.id)) world.ids[session.seq - 1] = session.id
  })

  const recorder = modules.recorder.createRecorder({
    dictation,
    keepCancelled: () => true,
    logError() {},
    sendCommand(command) {
      ;(world.commands[seqOf(command.id)] ??= []).push(command.type)
    },
    saveAudio(input) {
      const seq = seqOf(input.id)

      if (input.audio.length !== 1 || input.audio[0] !== seq)
        world.violate('OwnAudio', `the recording saved for dictation ${seq} was not its own audio`)

      return defer('save', seq)
    },
    reportError() {},
  })

  recorder.captureLoaded()

  const lastCommand = (seq) => world.commands[seq]?.at(-1)
  const recording = () => sessions().find((session) => session.state === 'recording')

  // The recorder waits for the pill renderer after it sends a stop command and before the audio save starts.
  const awaitingRenderer = () => {
    const now = recording()

    return Boolean(now && lastCommand(now.seq) === 'stop' && !world.calls.save[now.seq])
  }

  // So does a cancelled dictation whose audio is kept.
  const awaitingKept = () =>
    sessions().some((session) => session.state === 'keeping' && !world.calls.save[session.seq])

  world.enabled = (limit) => {
    const actions = []
    const now = recording()

    if (now || sessions().length < limit) actions.push({ type: 'toggle' })
    if (now) actions.push({ type: 'cancel' })

    for (let seq = 1; seq <= sessions().length; seq++)
      actions.push({ type: 'captureFinished', seq }, { type: 'captureFailed', seq })

    for (const op of world.pending) {
      actions.push({ type: 'resolve', kind: op.kind, seq: op.seq })
      if (op.kind === 'transcribe' || op.kind === 'clean')
        actions.push({ type: 'empty', kind: op.kind, seq: op.seq })

      actions.push({ type: 'reject', kind: op.kind, seq: op.seq })
    }

    if (!world.closed) actions.push({ type: 'close' })

    return actions
  }

  world.apply = async (action, settle) => {
    current = world

    const before = recording()

    const waiting =
      awaitingRenderer() || world.pending.some((op) => op.kind === 'save' && op.seq === before?.seq)

    const stopsBefore = before
      ? (world.commands[before.seq] ?? []).filter((type) => type === 'stop').length
      : 0

    try {
      if (action.type === 'toggle') recorder.toggle()
      else if (action.type === 'cancel') recorder.cancel()
      else if (action.type === 'captureFinished')
        void recorder.captureFinished({
          id: world.ids[action.seq - 1],
          audio: Uint8Array.of(action.seq),
        })
      else if (action.type === 'captureFailed')
        recorder.captureFailed({ id: world.ids[action.seq - 1], error: 'capture failed' })
      else if (action.type === 'close') {
        world.closed = true

        void dictation.close().then(() => {
          world.closeSettled = true
        })
      } else {
        const op = world.pending.find(
          (item) => item.kind === action.kind && item.seq === action.seq,
        )

        world.pending.splice(world.pending.indexOf(op), 1)
        if (action.kind === 'clean')
          world.cleanup[action.seq] = action.type === 'resolve' ? 'ok' : 'failed'
        if (action.type === 'reject') op.reject(new Error(`${action.kind} failed`))
        else if (action.type === 'empty') op.resolve('  ')
        else
          op.resolve(
            {
              save: `audio-${action.seq}`,
              transcribe: `raw-${action.seq}`,
              clean: `clean-${action.seq}`,
              deliver: { bundleId: 'check', appName: 'Check', windowTitle: null, project: null },
            }[action.kind],
          )
      }
    } catch (error) {
      world.violate(
        'NoInternalError',
        `${action.type} threw: ${error instanceof Error ? error.message : String(error)}`,
      )
    }

    await settle()

    if (action.type === 'toggle') {
      const after = recording()

      if (!before && !after)
        world.violate(
          'PillStaysUsable',
          'a click on the pill with no recording running did not start one',
        )
      if (before && !waiting && lastCommand(before.seq) === 'start' && after)
        world.violate(
          'PillStaysUsable',
          `a click on the pill did not stop the recording of dictation ${before.seq}`,
        )
      if (before && stopsBefore === 0 && !after && lastCommand(before.seq) !== 'stop')
        world.violate(
          'PillStaysUsable',
          `a click on the pill dropped the recording of dictation ${before.seq}`,
        )
    }

    for (const session of sessions()) {
      if (session.state === 'recording' && lastCommand(session.seq) === 'cancel')
        world.violate(
          'PillStaysUsable',
          `dictation ${session.seq} is still recording after its capture was cancelled, so the pill cannot start another`,
        )
    }

    if (
      world.closed &&
      !world.closeSettled &&
      !sessions().some((session) => ['delivering', 'keeping'].includes(session.state))
    )
      world.violate(
        'NothingStuck',
        'the app began to quit, no paste or cancelled recording is running, and quitting still waits',
      )
    if (world.pending.length === 0 && !awaitingRenderer() && !awaitingKept()) {
      for (const session of sessions()) {
        if (
          terminal.has(session.state) ||
          (session.state === 'recording' && lastCommand(session.seq) === 'start')
        )
          continue
        if (world.closed && session.state === 'ready') continue

        world.violate(
          'NothingStuck',
          `dictation ${session.seq} is left in ${session.state} with nothing more to wait for`,
        )
      }
    }

    current = null
  }

  world.key = () =>
    JSON.stringify([
      sessions().map((session) => [
        session.state,
        session.rawText,
        session.finalText,
        session.audioPath,
        Boolean(session.cleanupError),
      ]),
      world.commands,
      world.calls,
      world.cleanup,
      world.closed,
      world.closeSettled,
      world.pending.map((op) => `${op.kind}${op.seq}`).sort(),
    ])

  world.summary = () =>
    sessions()
      .map((session) => `${session.seq}:${session.state}`)
      .join(' ') || 'no dictations'

  return world
}

const words = {
  toggle: () => 'The user clicks the pill.',
  cancel: () => 'The user cancels the recording.',
  captureFinished: (a) => `The pill window sends the finished audio of dictation ${a.seq}.`,
  captureFailed: (a) => `The pill window reports that the capture of dictation ${a.seq} failed.`,
  close: () => 'The app begins to quit.',
  resolve: (a) =>
    ({
      save: `The audio of dictation ${a.seq} is saved.`,
      transcribe: `The provider returns the transcript of dictation ${a.seq}.`,
      clean: `The provider returns the cleaned text of dictation ${a.seq}.`,
      deliver: `The paste of dictation ${a.seq} finishes.`,
    })[a.kind],
  empty: (a) =>
    a.kind === 'transcribe'
      ? `The provider returns an empty transcript for dictation ${a.seq}.`
      : `The provider returns an empty cleanup for dictation ${a.seq}.`,
  reject: (a) =>
    ({
      save: `Saving the audio of dictation ${a.seq} fails.`,
      transcribe: `Transcribing dictation ${a.seq} fails.`,
      clean: `Cleaning up dictation ${a.seq} fails.`,
      deliver: `The paste of dictation ${a.seq} fails.`,
    })[a.kind],
}

async function replay(modules, path, settleLast) {
  const world = createWorld(modules)
  const trace = []

  // explore() extends only paths with no violation, so only the last step can add one.
  for (const [index, action] of path.entries()) {
    await world.apply(action, index === path.length - 1 ? settleLast : drain)
    trace.push(`${words[action.type](action)}  [${world.summary()}]`)
  }

  return { world, trace }
}

// The paths share one turn of the event loop. If a promise was rejected in it, each path runs again
// with its own turn, to learn which one it was.
async function replayAll(modules, paths) {
  const runs = []

  rejected = false
  for (const path of paths) runs.push(await replay(modules, path, drain))
  await turn()
  if (!rejected) return runs

  runs.length = 0
  for (const path of paths) runs.push(await replay(modules, path, turn))

  return runs
}

// Breadth first, so the first path that breaks a property is a shortest one.
// A correct pipeline needs at most 8 steps per dictation. The depth bound only stops broken variants that never settle.
async function explore(modules, limit, until = null) {
  const maxDepth = 12 * limit + 2
  let truncated = false
  const seen = new Set()
  const found = new Map()
  let queue = [[]]
  let states = 0

  while (queue.length) {
    const next = []

    for (let from = 0; from < queue.length; from += batchSize) {
      const paths = queue.slice(from, from + batchSize)

      for (const [index, { world, trace }] of (await replayAll(modules, paths)).entries()) {
        if (world.violations.length) {
          for (const violation of world.violations)
            if (!found.has(violation.property))
              found.set(violation.property, { ...violation, trace })
          if (until && found.has(until)) return { states, found, truncated }

          continue
        }

        const key = world.key()

        if (seen.has(key)) continue

        seen.add(key)
        states++

        if (paths[index].length >= maxDepth) {
          truncated = true
          continue
        }

        for (const action of world.enabled(limit)) next.push([...paths[index], action])
      }
    }

    queue = next
  }

  return { states, found, truncated }
}

// The files the model runs, loaded as text in this order. A file imports values only from the files
// above it, through the specifier written here. scripts/lint-rules.mjs reports any other import.
export const modelFiles = [
  {
    name: 'errorMessage',
    file: 'src/shared/lib/error-message.ts',
    specifier: '@shared/lib/error-message',
  },
  { name: 'errors', file: 'src/main/dictation/errors.ts', specifier: './errors' },
  { name: 'reducer', file: 'src/main/dictation/reducer.ts', specifier: './reducer' },
  { name: 'dictation', file: 'src/main/dictation/dictation.ts' },
  { name: 'recorder', file: 'src/main/dictation/recorder.ts' },
]

async function load(mutant) {
  const urls = {}
  const modules = {}

  for (const { name, file } of modelFiles) {
    let source = readFileSync(file, 'utf8')

    if (mutant?.file === name) {
      if (!source.includes(mutant.from))
        throw new Error(
          `STALE ${mutant.property}: update the mutant's from/to to break ${mutant.what}.`,
        )

      source = source.replace(mutant.from, mutant.to)
    }

    source = stripTypeScriptTypes(source)

    for (const { name: loaded, specifier } of modelFiles)
      if (urls[loaded] && specifier)
        source = source.replace(`'${specifier}'`, JSON.stringify(urls[loaded]))

    urls[name] = `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`
    modules[name] = await import(/* @vite-ignore */ urls[name])
  }

  return modules
}

// Each mutant breaks one line of the real code. The check must report the named property for it.
const mutants = [
  {
    property: 'SpokenOrder',
    file: 'reducer',
    what: 'a dictation still being transcribed or cleaned no longer holds back later ones',
    from: "      case 'recording':\n      case 'transcribing':\n      case 'cleaning':\n      case 'delivering':\n        return null",
    to: "      case 'transcribing':\n      case 'cleaning':\n        continue\n      case 'recording':\n      case 'delivering':\n        return null",
  },
  {
    property: 'OnePasteAtATime',
    file: 'reducer',
    what: 'a paste in flight no longer holds back the next dictation',
    from: "      case 'recording':\n      case 'transcribing':\n      case 'cleaning':\n      case 'delivering':\n        return null",
    to: "      case 'delivering':\n        continue\n      case 'recording':\n      case 'transcribing':\n      case 'cleaning':\n        return null",
  },
  {
    property: 'PasteOnce',
    file: 'dictation',
    what: 'a dictation is not marked as delivering before its paste starts',
    from: "      dispatch({ type: 'deliveryStarted', id: next.id })\n",
    to: '',
  },
  {
    property: 'OwnText',
    file: 'dictation',
    what: 'a successful cleanup is thrown away and the raw transcript is kept',
    from: "dispatch({ type: 'cleaned', id, finalText, cleanupError: null })",
    to: "dispatch({ type: 'cleaned', id, finalText: rawText, cleanupError: null })",
  },
  {
    property: 'OwnAudio',
    file: 'recorder',
    what: 'the recording is emptied before it is saved',
    from: 'deps.saveAudio(input)',
    to: 'deps.saveAudio({ ...input, audio: new Uint8Array(0) })',
  },
  {
    property: 'OwnAudio',
    file: 'recorder',
    what: 'a capture failure during the save cancels a recording whose audio already reached main',
    from: "    if (phase.type === 'stopping' && phase.result === 'saving') return\n",
    to: '',
  },
  {
    property: 'NothingStuck',
    file: 'dictation',
    what: 'a failed transcription is not recorded',
    from: "      rawText = await transcript(deps.transcribe, recording)\n    } catch (error) {\n      dispatch({ type: 'failed', id, error: errorMessage(error) })\n\n      return",
    to: '      rawText = await transcript(deps.transcribe, recording)\n    } catch (error) {\n      return',
  },
  {
    property: 'PillStaysUsable',
    file: 'recorder',
    what: 'the recorder does not return to idle after a failed capture',
    from: "    deps.dictation.cancel()\n    phase = { type: 'idle' }\n  }\n\n  function start(cue: StartCue = 'now')",
    to: "    deps.dictation.cancel()\n  }\n\n  function start(cue: StartCue = 'now')",
  },
  {
    property: 'NoPasteAfterClose',
    file: 'dictation',
    what: 'quitting no longer stops new pastes',
    from: 'const next = closed ? null : nextDeliverable(state)',
    to: 'const next = nextDeliverable(state)',
  },
  {
    property: 'NoInternalError',
    file: 'reducer',
    what: 'the reducer rejects a failure while transcribing',
    from: "      if (event.type === 'failed') {\n        return { ...session, state: 'failed', step: 'transcribing', error: event.error }\n      }\n",
    to: '',
  },
]

const harms = {
  SpokenOrder: 'Sentences land in the document in the wrong order.',
  OnePasteAtATime: 'Two pastes share the clipboard and one text replaces the other.',
  PasteOnce: 'The same sentence appears twice.',
  OwnText: 'The wrong or an unclean text is pasted.',
  OwnAudio: 'The user pays for and receives a transcript of the wrong audio.',
  NothingStuck: 'A dictation never arrives and holds back every later one.',
  PillStaysUsable: 'The pill ignores clicks until the app restarts.',
  NoPasteAfterClose: 'Text is pasted into another app while OpenYap is closing.',
  NoInternalError: 'A dictation is silently lost.',
}

const triage = `Triage:
1. If the steps are possible and cause the harm above, fix the product code without weakening the property.
2. If a promise intentionally changes, get the user's agreement to the harm before changing the property and matching check.
3. If a step cannot happen or a fake no longer matches the dependency, fix this checker and rerun every mutant.
A failure on unchanged code is a finding: report its shortest sequence, without weakening the property.`

export async function verifyPipeline(limit) {
  const { states, found, truncated } = await checkedExplore(await load(), limit)

  const failures = [...found].map(
    ([property, violation]) =>
      `BROKEN ${property}: ${properties[property]}\nHarm: ${harms[property]}\nWhat happened: ${violation.detail}\nShortest sequence:\n${violation.trace.map((step, i) => `  ${i + 1}. ${step}`).join('\n')}`,
  )

  if (truncated)
    failures.push(
      'Search hit the depth bound. Check whether the pipeline fails to settle or explore() needs a larger bound.',
    )
  if (failures.length) throw new Error(`${failures.join('\n\n')}\n\n${triage}`)

  return states
}

export const mutantNames = mutants.map((mutant) => `${mutant.property}: ${mutant.what}`)

export async function verifyMutant(index) {
  const mutant = mutants[index]
  const { found } = await checkedExplore(await load(mutant), 2, mutant.property)

  if (!found.has(mutant.property))
    throw new Error(
      `MISSED ${mutant.property}: ${mutant.what}. Harm: ${harms[mutant.property]} Fix the checker before trusting a pass. Reported instead: ${[...found.keys()].join(', ') || 'nothing'}.\n${triage}`,
    )
}

async function checkedExplore(modules, limit, until) {
  process.on('unhandledRejection', onUnhandledRejection)

  try {
    return await explore(modules, limit, until)
  } finally {
    current = null
    process.off('unhandledRejection', onUnhandledRejection)
  }
}
