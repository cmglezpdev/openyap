import { $ } from '../ease'
import { I } from '../icons'
import { seg } from './shared'

export const WORDS = [
  'OpenYap',
  'Claude Code',
  'Vercel',
  'Electron',
  'pnpm',
  'shadcn/ui',
  'TypeScript',
  'Tailwind',
  'Recharts',
  'Ghostty',
  'Linear',
  'Ana Ortega',
]

export function dictionaryHTML() {
  return `<div class="card dict" style="padding:0">
    <div class="dict-input">${I('plus')}<span><span class="txt"></span><span class="ph-text">Add a word, or paste a list</span></span><span class="addon">Add ${I('enter')}</span></div>
    <div class="board"></div>
    <div class="dict-foot"><span class="count">12 words</span>${seg(
      [
        ['new', 'Newest'],
        ['az', 'A to Z'],
      ],
      'new',
    )}</div>
    <div class="card lifted heard" style="padding:0">
      <div class="row"><span class="lbl">Heard</span><p style="margin:0" class="h-said"></p></div>
      <div class="row"><span class="lbl">Pasted</span><p style="margin:0" class="h-pasted"></p></div>
    </div>
  </div>`
}

export function makeDictionary(app: HTMLElement) {
  const page = $('[data-page=dictionary]', app)

  page.innerHTML = dictionaryHTML()

  const txt = $('.txt', page),
    ph = $('.ph-text', page),
    addon = $('.addon', page),
    board = $('.board', page),
    heard = $('.heard', page)

  function reset() {
    board.innerHTML = WORDS.map((w) => `<span class="wtag">${w}</span>`).join('')
    text('')
    $('.dict-input', page).classList.remove('focus')
    $('.count', page).textContent = WORDS.length + ' words'
    heard.classList.remove('on')
    $('.h-said', page).innerHTML = ''
    $('.h-pasted', page).innerHTML = '<span style="color:var(--muted-foreground)">…</span>'
  }

  function text(s: string) {
    txt.textContent = s
    ph.style.display = s ? 'none' : ''
    addon.classList.toggle('on', !!s)
    txt.classList.toggle('caret', $('.dict-input', page).classList.contains('focus'))
  }

  function focus(on: boolean) {
    $('.dict-input', page).classList.toggle('focus', on)
    txt.classList.toggle('caret', on)
  }

  function add(w: string) {
    board.insertAdjacentHTML('afterbegin', `<span class="wtag new" data-w="${w}">${w}</span>`)
    text('')
    $('.count', page).textContent = WORDS.length + 1 + ' words'
  }

  return { page, reset, text, focus, add, txt, heard }
}
