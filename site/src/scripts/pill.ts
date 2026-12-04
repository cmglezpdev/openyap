import type { Film } from './film'
import { $, $$ } from './ease'
import { clamp, replay } from './ease'

export function level(t: number, i: number) {
  const words = Math.max(0, Math.sin(t * 2.3 + 0.4) + 0.65) / 1.65
  const syl = 0.5 + 0.5 * Math.sin(t * 9.1 + Math.sin(t * 3.3) * 2)
  const shape = [0.55, 0.82, 1, 0.95, 0.86, 0.74, 0.66, 0.52, 0.4, 0.3][i]
  const jit = 0.5 + 0.5 * Math.sin(t * (11 + i * 2.7) + i * 1.9)

  return clamp(words * (0.35 + 0.65 * syl) * shape * (0.6 + 0.55 * jit))
}

/* =====================================================================
   The pill (PillView.tsx, pill.css)
   ===================================================================== */
export const PILL: Record<string, { kind: string; w: number; h: number; label?: string }> = {
  idle: { kind: 'idle', w: 104, h: 30 },
  recording: { kind: 'rec', w: 128, h: 36 },
  transcribing: { kind: 'proc', w: 122.703125, h: 34, label: 'Transcribing' },
  cleaning: { kind: 'proc', w: 118.9375, h: 34, label: 'Cleaning up' },
  pasting: { kind: 'proc', w: 91.625, h: 34, label: 'Pasting' },
}

export function makePill(zone: HTMLElement) {
  zone.insertAdjacentHTML(
    'beforeend',
    `<div class="pill">
    <div class="pnotice" hidden><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 7.5v5M12 16.5v.01"/></svg><p></p><span class="more">more</span></div>
    <div class="capsule">
      <div class="cc idle on"><span class="idle-dots">${'<i></i>'.repeat(10)}</span></div>
      <div class="cc rec"><span class="ctl"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M18 6 6 18"/></svg></span><span class="abars">${'<i></i>'.repeat(10)}</span><span class="ctl"><svg viewBox="0 0 24 24"><path d="m5 12 5 5L20 7"/></svg></span></div>
      <div class="cc proc"><span class="pstat"><span class="plabel"></span><span class="working"><i></i><i></i><i></i></span></span></div>
    </div></div>`,
  )

  const pill = $(':scope > .pill:last-child', zone)

  const cap = $('.capsule', pill),
    bars = $$('.abars i', pill),
    label = $('.plabel', pill),
    notice = $('.pnotice', pill)

  let state = '',
    shown = ''

  const P = {
    el: pill,
    set(s: string) {
      if (s === state) return

      state = s

      const k = PILL[s]

      cap.style.width = k.w + 'px'
      cap.style.height = k.h + 'px'
      for (const c of $$('.cc', cap)) c.classList.toggle('on', c.classList.contains(k.kind))

      if (k.label && k.label !== shown) {
        shown = k.label

        label.innerHTML = Array.from(
          k.label,
          (ch, i) => `<span style="--i:${i}">${ch === ' ' ? '&nbsp;' : ch}</span>`,
        ).join('')
      }
      if (s !== 'recording') bars.forEach((b) => (b.style.transform = 'scaleY(.16)'))
    },
    levels(t: number, gain = 1) {
      bars.forEach((b, i) => (b.style.transform = `scaleY(${0.16 + level(t, i) * gain * 0.84})`))
    },
    dock(pos: 'left' | 'center' | 'right') {
      pill.style.left = { left: '15%', center: '50%', right: '85%' }[pos]
    },
    hide(on: boolean) {
      pill.classList.toggle('hidden', on)
    },
    notice(text: string | null) {
      if (!text) {
        notice.hidden = true

        return
      }

      $('p', notice).textContent = text
      notice.hidden = false
      replay(notice, 'in')
    },
    reset() {
      state = ''
      P.set('idle')
      P.dock('center')
      P.hide(false)
      P.notice(null)
    },
  }

  P.reset()

  return P
}

// Keys shown on screen while a film presses them.
export function hudFilm(film: Film, hud: HTMLElement, t: number, keys: string[], dur = 0.95) {
  film.at(t, () => {
    hud.innerHTML = keys
      .map((k) => `<span class="keycap">${k}</span>`)
      .join(keys.length > 1 ? '<span>+</span>' : '')

    hud.classList.add('on')
  })

  film.at(t + 0.14, () => $$('.keycap', hud).forEach((k) => k.classList.add('down')))
  film.at(t + 0.5, () => $$('.keycap', hud).forEach((k) => k.classList.remove('down')))
  film.at(t + dur, () => hud.classList.remove('on'))
}

export const OPT_D = ['⌥ Option', 'D']
