import { $, $$ } from '../ease'
import { I } from '../icons'

export const PAGES: Record<string, { label: string; desc: string }> = {
  history: { label: 'History', desc: 'Your dictations, newest first.' },
  analytics: { label: 'Analytics', desc: 'Words, time and cost of the requests from this Mac.' },
  dictionary: {
    label: 'Dictionary',
    desc: 'Names and words that the cleanup model must spell correctly.',
  },
  speech: { label: 'Speech to text', desc: 'The model that turns your voice into text.' },
  cleanup: { label: 'Cleanup', desc: 'The model and the prompt that edit your dictation.' },
  keys: { label: 'API keys', desc: 'Named keys for the providers you use. They stay on this Mac.' },
  settings: { label: 'Settings', desc: 'Appearance, hotkeys, sound and projects.' },
}

export const link = (p: string) =>
  `<li><a class="sb-link press" data-to="${p}">${I(p, 'tab-icon ' + p)}<span>${PAGES[p].label}</span></a></li>`

export const seg = (items: [string, string, string?][], on: string | undefined, cls = '') =>
  `<div class="seg ${cls}"><span class="mk"></span>${items.map(([v, l, tone]) => `<button data-v="${v}" aria-pressed="${v === on}"${tone ? ` data-tone="${tone}"` : ''}>${l}</button>`).join('')}</div>`

export function segSet(s: HTMLElement, v: string | undefined) {
  if (!s) return

  let on

  for (const b of $$('button', s)) {
    const p = b.dataset.v === v

    b.setAttribute('aria-pressed', String(p))
    if (p) on = b
  }

  const mk = $('.mk', s)

  if (on && on.offsetWidth) {
    mk.style.left = on.offsetLeft + 'px'
    mk.style.width = on.offsetWidth + 'px'
  }

  s.classList.toggle('raw-on', on?.dataset.tone === 'raw')
}

export const fixSegs = (root: HTMLElement) =>
  $$('.seg', root).forEach((s) => segSet(s, $('[aria-pressed=true]', s)?.dataset.v))
