// Writes sounds-data.js from the app's wav files: a small mp3 and the real peaks of each cue.
//   node docs/prototypes/ui2/pages/settings/gen-sounds.mjs   (needs ffmpeg)
import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const source = join(here, '../../../../../src/renderer/sounds')
// One bar is 20 ms, so a short sound looks short. The longest cue is 400 ms.
const bars = 20
const sounds = {}

for (const id of ['felt', 'felt-duo', 'thock', 'pop', 'tick', 'chime']) {
  sounds[id] = {}

  for (const cue of ['start', 'stop']) {
    const wav = join(source, `${id}-${cue}.wav`)
    const mp3 = join(tmpdir(), `openyap-${id}-${cue}.mp3`)
    const run = (...args) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, ...args])

    run('-ac', '1', '-b:a', '64k', '-map_metadata', '-1', '-id3v2_version', '0', mp3)

    const raw = run('-ac', '1', '-ar', '22050', '-f', 'f32le', '-')
    const samples = new Float32Array(raw.buffer, raw.byteOffset, raw.byteLength / 4)
    const size = 22050 * 0.02

    const peaks = Array.from({ length: bars }, (_, index) =>
      samples
        .subarray(Math.floor(index * size), Math.floor((index + 1) * size))
        .reduce((top, value) => Math.max(top, Math.abs(value)), 0),
    )

    sounds[id][cue] = {
      ms: Math.round((samples.length / 22050) * 1000),
      peaks,
      mp3: readFileSync(mp3).toString('base64'),
    }
  }
}

for (const sound of Object.values(sounds)) {
  const top = Math.max(...sound.start.peaks, ...sound.stop.peaks)

  for (const cue of Object.values(sound))
    cue.peaks = cue.peaks.map((peak) => Number(((peak / top) ** 0.8).toFixed(2)))
}

writeFileSync(
  join(here, 'sounds-data.js'),
  `// Made by gen-sounds.mjs from src/renderer/sounds.\nUI2.data.cues = ${JSON.stringify(sounds)}\n`,
)
