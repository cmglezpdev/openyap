import { mkdirSync, writeFileSync } from 'node:fs'

const rate = 48000,
  out = new URL('../src/renderer/sounds/', import.meta.url)

mkdirSync(out, { recursive: true })

const TAU = 2 * Math.PI

function wav(L, R) {
  const n = L.length,
    b = Buffer.alloc(44 + n * 4)

  b.write('RIFF', 0)
  b.writeUInt32LE(36 + n * 4, 4)
  b.write('WAVEfmt ', 8)
  b.writeUInt32LE(16, 16)
  b.writeUInt16LE(1, 20)
  b.writeUInt16LE(2, 22)
  b.writeUInt32LE(rate, 24)
  b.writeUInt32LE(rate * 4, 28)
  b.writeUInt16LE(4, 32)
  b.writeUInt16LE(16, 34)
  b.write('data', 36)
  b.writeUInt32LE(n * 4, 40)

  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(L[i] * 32767), 44 + i * 4)
    b.writeInt16LE(Math.round(R[i] * 32767), 46 + i * 4)
  }

  return b
}

const env = (t, a, tau) => (t < 0 ? 0 : Math.min(1, t / a) ** 2 * Math.exp(-t / tau))
let seed = 829061088

const noise = () => {
  seed = (seed * 16807) % 2147483647

  return seed / 1073741823.5 - 1
}

const mallet = (f, t) => {
  if (t < 0) return 0

  const p = f * (1 + 0.015 * Math.exp(-t / 0.01))

  return (
    env(t, 0.0015, 0.085) *
    (Math.sin(TAU * p * t) + 0.12 * Math.sin(TAU * p * 3.99 * t) * Math.exp(-t / 0.01))
  )
}

const thock = (f, t) => {
  if (t < 0) return 0

  const p = f * (1 + 0.6 * Math.exp(-t / 0.004))

  return env(t, 0.0008, 0.022) * Math.sin(TAU * p * t) + 0.25 * env(t, 0.0003, 0.003) * noise()
}

function room(x, offs) {
  const combs = [1116, 1188, 1277, 1356].map((d) => ({
    d: Math.round((((d + offs) * rate) / 44100) * 0.55),
    b: [],
    i: 0,
    s: 0,
  }))

  combs.forEach((c) => {
    c.b = new Float64Array(c.d)
  })

  const aps = [556, 441].map((d) => ({
    d: Math.round((((d + offs) * rate) / 44100) * 0.55),
    b: null,
    i: 0,
  }))

  aps.forEach((a) => {
    a.b = new Float64Array(a.d)
  })

  return x.map((v) => {
    let y = 0

    for (const c of combs) {
      const o = c.b[c.i]

      c.s = o * 0.6 + c.s * 0.4
      c.b[c.i] = v + c.s * 0.72
      c.i = (c.i + 1) % c.d
      y += o
    }

    y /= 4

    for (const a of aps) {
      const o = a.b[a.i]

      a.b[a.i] = y + o * 0.5
      a.i = (a.i + 1) % a.d
      y = o - y * 0.5
    }

    return y
  })
}

function finish(dry, { cutoff = 4500, wet = 0.14, peakDb = -14 } = {}) {
  const k = 1 - Math.exp((-TAU * cutoff) / rate),
    h = Math.exp((-TAU * 120) / rate)

  let lp = 0,
    hpx = 0,
    hpy = 0

  const d = dry.map((v) => {
    lp += k * (v - lp)
    hpy = h * (hpy + lp - hpx)
    hpx = lp

    return hpy
  })

  const L = room(d, 0),
    R = room(d, 23)

  let l = d.map((v, i) => v + wet * L[i]),
    r = d.map((v, i) => v + wet * R[i])

  const peak = Math.max(...l.map(Math.abs), ...r.map(Math.abs)),
    g = 10 ** (peakDb / 20) / peak

  const n = l.length,
    fade = Math.round(0.04 * rate)

  const w = (i) => g * Math.min(1, (n - i) / fade)

  return [l.map((v, i) => v * w(i)), r.map((v, i) => v * w(i))]
}

const len = (s) => Math.round(s * rate)

const render = (s, fn, o) =>
  finish(
    Array.from({ length: len(s) }, (_, i) => fn(i / rate)),
    o,
  )

const set = {
  felt: [render(0.35, (t) => mallet(587.3, t)), render(0.35, (t) => mallet(440, t))],
  'felt-duo': [
    render(0.4, (t) => mallet(523.3, t) + 0.85 * mallet(784, t - 0.06)),
    render(0.4, (t) => mallet(784, t) + 0.85 * mallet(523.3, t - 0.06)),
  ],
  thock: [
    render(0.25, (t) => thock(900, t) + 0.6 * thock(1350, t - 0.035), { wet: 0.1 }),
    render(0.25, (t) => thock(1350, t) + 0.6 * thock(800, t - 0.035), { wet: 0.1 }),
  ],
}

for (const [name, [start, stop]] of Object.entries(set)) {
  writeFileSync(new URL(`${name}-start.wav`, out), wav(...start))
  writeFileSync(new URL(`${name}-stop.wav`, out), wav(...stop))
}

const popEnv = (t, attack, tau) => (t < 0 ? 0 : Math.min(1, t / attack) * Math.exp(-t / tau))
const tone = (f, t) => Math.sin(2 * Math.PI * f * t)

function renderPop(seconds, fn) {
  const samples = Array.from({ length: Math.round(seconds * 44100) }, (_, i) => fn(i / 44100))
  const gain = 10 ** (-14 / 20) / Math.max(...samples.map(Math.abs))

  return samples.map(
    (value, i) => value * gain * Math.min(1, (samples.length - 1 - i) / Math.round(0.04 * 44100)),
  )
}

const pop = (f0, f1) =>
  renderPop(0.1, (t) => {
    const k = Math.min(1, t / 0.04)

    const phase =
      2 * Math.PI * (f0 * t + (f1 - f0) * ((k * t) / 2 + (t > 0.04 ? (t - 0.04) / 2 : 0)))

    return popEnv(t, 0.002, 0.025) * Math.sin(phase)
  })

const tick = (f) =>
  renderPop(
    0.18,
    (t) => popEnv(t, 0.002, 0.06) * (tone(f, t) + 0.3 * tone(f * 3.93, t) * Math.exp(-t / 0.012)),
  )

const chimeNote = (f, t) =>
  t < 0 || t > 0.09
    ? 0
    : tone(f, t) *
      (t < 0.015
        ? 0.0001 + ((0.2 - 0.0001) * t) / 0.015
        : 0.2 * (0.0001 / 0.2) ** ((t - 0.015) / 0.075))

const chime = (first, second) =>
  Array.from(
    { length: Math.round(0.205 * 44100) },
    (_, i) => chimeNote(first, i / 44100) + chimeNote(second, i / 44100 - 0.115),
  )

for (const [name, samples] of Object.entries({
  'pop-start': pop(420, 900),
  'pop-stop': pop(900, 420),
  'tick-start': tick(784),
  'tick-stop': tick(523.3),
  'chime-start': chime(523.25, 659.25),
  'chime-stop': chime(587.33, 440),
})) {
  const bytes = Buffer.alloc(44 + samples.length * 2)

  bytes.write('RIFF', 0)
  bytes.writeUInt32LE(36 + samples.length * 2, 4)
  bytes.write('WAVEfmt ', 8)
  bytes.writeUInt32LE(16, 16)
  bytes.writeUInt16LE(1, 20)
  bytes.writeUInt16LE(1, 22)
  bytes.writeUInt32LE(44100, 24)
  bytes.writeUInt32LE(88200, 28)
  bytes.writeUInt16LE(2, 32)
  bytes.writeUInt16LE(16, 34)
  bytes.write('data', 36)
  bytes.writeUInt32LE(samples.length * 2, 40)
  samples.forEach((value, i) => bytes.writeInt16LE(Math.round(value * 32767), 44 + i * 2))
  writeFileSync(new URL(`${name}.wav`, out), bytes)
}
