import type { CardEntry } from './history'
import { version } from '../../site'
import { $, $$ } from '../ease'
import { replay } from '../ease'
import { I } from '../icons'
import { PAGES, link, segSet, fixSegs } from './shared'
import { cardHTML, BASE_CARDS, card } from './history'
import { makeAnalytics } from './analytics'
import { makeDictionary } from './dictionary'
import { heroHTML } from './model-shared'
import { SPEECH_MODELS, speechHTML } from './speech'
import { cleanupHTML } from './cleanup'
import { keysHTML, DIALOG } from './keys'
import { sc, settingsHTML } from './settings'

// The update popover offers the next patch release, so it always reads as an upgrade.
const nextVersion = version.replace(/\d+$/, (patch) => String(Number(patch) + 1))

export function appHTML() {
  return `<div class="app">
    <div class="lights"><i></i><i></i><i></i></div>
    <button class="btn ghost icon-sm trigger">${I('panel')}</button>
    <div class="sb"><nav class="sb-nav"><span class="nav-marker"></span>
      <div class="sb-content">
        <div class="sb-group"><div class="sb-label">Workspace</div><ul>${['history', 'analytics', 'dictionary'].map(link).join('')}</ul></div>
        <div class="sb-group"><div class="sb-label">Models</div><ul>${['speech', 'cleanup', 'keys'].map(link).join('')}</ul></div>
      </div>
      <div class="sb-footer"><ul style="flex:1">${link('settings')}</ul><button class="update-btn press" hidden>${I('refresh')}</button></div>
    </nav></div>
    <div class="inset">
      <header class="ph"><div class="ph-title"><h1></h1><p></p></div>
        <div class="ph-actions" style="position:relative">
          <div data-for="analytics" hidden><button class="btn value press rp-btn" aria-expanded="false">${I('calendar')}<span class="rp-l">Last 30 days</span>${I('chevrons')}</button><button class="btn outline press">${I('filter')}Filter</button>
            <div class="popover range-pop" hidden>${[
              ['7d', 'Last 7 days'],
              ['30d', 'Last 30 days'],
              ['90d', 'Last 90 days'],
              ['month', 'This month'],
              ['all', 'All time'],
            ]
              .map(([r, l]) => `<button data-r="${r}">${l}${I('check')}</button>`)
              .join('')}<hr><button data-r="custom">Custom…</button></div></div>
          <div data-for="keys" hidden><button class="btn secondary press add-key">${I('plus')}Add key</button></div>
        </div>
      </header>
      <div class="pages">
        <div class="page" data-page="history"><div class="toolbar"><span class="search">${I('search')}Search dictations<span class="kbd">⌘F</span></span><button class="btn outline">${I('filter')}Filter</button><button class="btn outline">${I('drive')}4.2 MB</button><button class="btn outline">${I('trash')}Clear all</button></div><div class="daylabel">Today</div><ul class="cards"></ul></div>
        <div class="page" data-page="analytics"></div>
        <div class="page" data-page="dictionary"></div>
        <div class="page" data-page="speech">${speechHTML()}</div>
        <div class="page" data-page="cleanup">${cleanupHTML()}</div>
        <div class="page" data-page="keys">${keysHTML()}</div>
        <div class="page" data-page="settings" style="padding-top:6px">${settingsHTML()}</div>
      </div>
    </div>
    ${DIALOG}
    <div class="popover upd-pop" hidden><b>OpenYap ${nextVersion} is available</b><p>You have ${version}</p><h4>Features</h4><ul><li>Check for updates from the sidebar</li><li>Show the app version in Settings</li></ul><h4>Bug fixes</h4><ul><li>Keep the pill above full-screen apps</li><li>Paste long dictations in one piece</li></ul><button class="btn default press">Update and restart</button></div>
    <div class="toast"></div>
  </div>`
}

export function makeApp(host: HTMLElement) {
  host.insertAdjacentHTML('afterbegin', appHTML())

  const app = $('.app', host)
  let currentPage: string | null = null
  const analytics = makeAnalytics(app)
  const dict = makeDictionary(app)
  const cards = $('[data-page=history] .cards', app)

  const history = {
    reset(extra: CardEntry[] = []) {
      cards.innerHTML = [...extra, ...BASE_CARDS].map(cardHTML).join('')
      fixSegs(cards)
    },
    add(e: CardEntry) {
      cards.insertAdjacentHTML('afterbegin', cardHTML(e))

      const li = $(':scope > .citem', cards)

      li.classList.add('collapsed', 'entering')
      void li.offsetWidth
      li.classList.remove('collapsed')

      return card(li)
    },
    card: (id: string) => card($(`[data-id="${id}"]`, cards)),
  }

  function go(name: string, anim = true) {
    const changed = currentPage !== name

    currentPage = name

    for (const a of $$('.sb-link', app)) {
      const on = a.dataset.to === name

      a.toggleAttribute('aria-current', on)
      if (on) a.setAttribute('aria-current', 'page')

      const svg = a.querySelector('svg')

      if (!svg) throw new Error('Missing sidebar icon')

      svg.classList.remove('play')

      if (on && anim && changed) {
        void svg.getBoundingClientRect()
        svg.classList.add('play')
      }
    }

    const active = $(`.sb-link[data-to=${name}]`, app)
    const mk = $('.nav-marker', app)

    mk.style.top = active.offsetTop + 'px'
    mk.style.height = active.offsetHeight + 'px'
    $('.ph h1', app).textContent = PAGES[name].label
    $('.ph p', app).textContent = PAGES[name].desc
    if (anim) replay($('.ph-title', app), 'animate-title')

    for (const p of $$('.page', app)) p.hidden = p.dataset.page !== name
    for (const a of $$('.ph-actions > [data-for]', app)) a.hidden = a.dataset.for !== name
    const page = $(`.page[data-page=${name}]`, app)

    page.scrollTop = 0
    $('.ph', app).classList.remove('scrolled')
    if (anim) replay(page, 'page-enter')
    else page.classList.remove('page-enter')

    fixSegs(page)
    if (name === 'analytics') analytics.relayout()
  }

  function reset() {
    $$('.hover, .pressed', app).forEach((e) => e.classList.remove('hover', 'pressed'))
    history.reset()
    analytics.reset()
    dict.reset()
    // Models and keys
    $$('.krow.new', app).forEach((k) => k.remove())
    dialog(false)
    speech('openai/whisper-1', false)
    $('.b-res', app).innerHTML = 'Run a test to see the cleaned text.'
    $('.b-res', app).style.color = 'var(--muted-foreground)'
    // Settings
    $('.sc-toggle', app).innerHTML = sc(['⌥ Option', 'D'])
    $('.sc-toggle', app).classList.remove('listening')
    $('.s-msg', app).hidden = true
    $$('.saved', app).forEach((s) => s.classList.remove('on'))
    dock('center')
    $('.sw-hide', app).setAttribute('aria-checked', 'false')
    $('.update-btn', app).hidden = true
    $('.upd-pop', app).hidden = true
    $('.toast', app).classList.remove('on')
    currentPage = null
  }

  function dialog(open: boolean) {
    $('.scrim', app).classList.toggle('on', open)
    $('.dialog', app).classList.toggle('on', open)
    if (!open) return

    segSet($('.d-seg', app), 'gw')
    $('.d-url', app).style.display = 'none'

    for (const f of $$('.f-name, .f-key', app)) {
      $('.v', f).textContent = ''
      $('.ph-text', f).style.display = ''
      f.classList.remove('focus')
    }
  }

  function speech(id: string, anim = true) {
    const m = SPEECH_MODELS.find((s) => s[0] === id)

    if (!m) throw new Error(`Unknown speech model: ${id}`)

    const box = $('.m-hero', app)

    box.innerHTML = heroHTML(m[0], m[1], m[2], 'Per minute of audio', ['OpenAI', '••••3a1f'])
    if (anim) replay($('.mhero', box), 'swap')

    $$('.mrow', app).forEach((r) => r.classList.toggle('on', r.dataset.id === id))
  }

  const dock = (d: 'left' | 'center' | 'right') =>
    $$('.dock-opt', app).forEach((o) =>
      o.setAttribute('aria-checked', String(o.dataset.dock === d)),
    )

  const toast = (html: string | null) => {
    const t = $('.toast', app)

    if (html) t.innerHTML = html

    t.classList.toggle('on', !!html)
  }

  return { app, analytics, dict, history, go, reset, dialog, speech, dock, toast }
}
