import { $, $$ } from '../ease'
import { E, replay } from '../ease'
import { I } from '../icons'
import { Film } from '../film'
import { makePill, hudFilm, OPT_D } from '../pill'
import { makeApp } from '../app/shell'

const SPOKEN =
  'um so can you refactor the auth middleware to use the new session helper and uh add tests for the expired token case'

const PASTED =
  'Refactor the auth middleware to use the new session helper, and add tests for the expired token case.'

export function heroFilm(root: HTMLElement) {
  root.innerHTML = `
    <div class="menubar"><b>Terminal</b><span>Shell</span><span>Edit</span><span>View</span><span>Window</span><span>Help</span><span class="sp"></span>
      <span class="tray" title="OpenYap"><svg viewBox="0 0 16 16"><rect x="5.5" y="1.5" width="5" height="8" rx="2.5"/><path d="M3 7.5v1a5 5 0 0 0 10 0v-1M8 13.5v1M5.5 14.5h5"/></svg></span>
      <span class="ico">${I('wifi')}</span><span class="ico">${I('battery')}</span><span>Thu Dec 3&nbsp;&nbsp;9:41 AM</span></div>
    <div class="term"><div class="bar"><span class="lt"><i></i><i></i><i></i></span><span class="tt">openyap — claude — 88×26</span></div>
      <div class="scr">
        <div class="cc-box"><div class="t"><b>✻</b> Welcome to Claude Code!</div><div class="m">&nbsp;</div><div class="m">&nbsp;&nbsp;/help for help, /status for your current setup</div><div class="m">&nbsp;</div><div class="m">&nbsp;&nbsp;cwd: /Users/you/dev/openyap</div></div>
        <div class="tr-log"></div>
        <div class="prompt"><span class="gt">&gt;</span><span class="hint">Try "how does &lt;filepath&gt; work?"</span><span class="typed"></span><span class="tcaret" hidden></span></div>
        <div class="help">? for shortcuts</div>
      </div></div>
    <div class="popover tray-menu"><button data-m="open">Open OpenYap</button><button>Start dictation <span class="kbd">⌥D</span></button><hr><button>Quit OpenYap</button></div>
    <div class="oy-win"></div>
    <div class="voice"><span class="mic"></span><span class="vt"></span></div>
    <div class="hud"></div>
    <div class="dockzone"></div>`

  const X = makeApp($('.oy-win', root))

  X.go('history', false)

  const P = makePill($('.dockzone', root))

  const hud = $('.hud', root),
    voice = $('.voice', root),
    log = $('.tr-log', root),
    typed = $('.prompt .typed', root),
    hint = $('.prompt .hint', root),
    caret = $('.tcaret', root)

  const menu = $('.tray-menu', root),
    tray = $('.tray', root),
    win = $('.oy-win', root)

  const f = new Film('hero', root, 26, { instantLoop: true })

  f.beats = [
    [0, 'Click into Claude Code'],
    [1.9, 'Press ⌥D and talk'],
    [6.5, 'Press again. OpenYap transcribes and cleans up'],
    [9.0, 'The text is pasted at your cursor'],
    [12.4, 'Open OpenYap from the menu bar'],
    [17.2, 'Close the window. OpenYap stays in the menu bar'],
    [18.8, 'Reopen it any time'],
  ]

  const newCard = {
    id: 'hero',
    time: 'just now',
    text: PASTED,
    words: 19,
    dur: '0:06',
    cost: '$0.0026',
    app: 'Terminal / openyap',
    diff: 'x',
  }

  const menuSet = (on: boolean) => {
    const wasOn = menu.classList.contains('on')

    menu.classList.toggle('on', on)
    menu.classList.toggle('off', !on && wasOn)
    tray.classList.toggle('on', on)
  }

  const winSet = (on: boolean) => {
    win.classList.toggle('on', on)
    win.classList.toggle('off', !on)
  }

  f.reset(() => {
    P.reset()
    hud.classList.remove('on')
    voice.classList.remove('on')
    $('.vt', voice).innerHTML = ''
    log.innerHTML = ''
    typed.textContent = ''
    hint.hidden = false
    caret.hidden = true
    menu.classList.remove('on', 'off')
    tray.classList.remove('on')
    win.classList.remove('on', 'off')
    X.history.reset([newCard])
    $$('.hover', root).forEach((h) => h.classList.remove('hover'))
  })

  const c = f.cur.home(600, 500)

  f.span(0, 0.4, (p) => (root.style.opacity = String(p)), E.lin)
  f.span(25.5, 26, (p) => (root.style.opacity = String(1 - p)), E.lin)
  c.move(0.4, 0.9, '.prompt', { at: [0.45, 0.5] })
  c.click(1.4, '.prompt')

  f.at(1.45, () => {
    hint.hidden = true
    caret.hidden = false
  })

  hudFilm(f, hud, 1.9, OPT_D)

  f.at(2.05, () => {
    P.set('recording')
    voice.classList.add('on')
  })

  const words = SPOKEN.split(' ')

  f.span(
    2.3,
    6.3,
    (_, __, p) => {
      const n = Math.round(p * words.length)
      const shown = words.slice(Math.max(0, n - 9), n)

      $('.vt', voice).innerHTML =
        (n > 9 ? '…' : '') +
        shown.map((w, i) => (i === shown.length - 1 ? `<em>${w}</em>` : w)).join(' ')
    },
    E.lin,
  )

  f.span(2.05, 6.6, (_, __, p) => P.levels(2.05 + p * 4.55), E.lin)
  hudFilm(f, hud, 6.5, OPT_D)

  f.at(6.65, () => {
    P.set('transcribing')
    voice.classList.remove('on')
  })

  f.at(7.7, () => P.set('cleaning'))
  f.at(8.6, () => P.set('pasting'))

  f.at(9.0, () => {
    typed.textContent = PASTED
    replay(typed, 'flash')
  })

  f.at(9.35, () => P.set('idle'))
  hudFilm(f, hud, 10.2, ['↩ Return'], 0.8)

  f.at(10.35, () => {
    typed.textContent = ''

    log.insertAdjacentHTML(
      'beforeend',
      `<div class="you">&gt; <span>${PASTED}</span></div><div class="think" style="margin-top:8px">✻ <span>Thinking…</span></div>`,
    )
  })

  f.at(11.9, () => {
    $('.think', log)?.remove()

    log.insertAdjacentHTML(
      'beforeend',
      '<div class="dot" style="margin-top:8px">I\'ll read the middleware and the session helper first.</div>',
    )
  })

  f.at(12.6, () =>
    log.insertAdjacentHTML(
      'beforeend',
      '<div class="dot tool" style="margin-top:6px">Read(src/main/auth/middleware.ts)</div><div class="sub">⎿ Read 84 lines</div>',
    ),
  )

  c.move(12.4, 1.1, '.tray')
  c.click(13.6, '.tray')
  f.at(13.65, () => menuSet(true))
  c.move(13.9, 0.45, '.tray-menu [data-m=open]', { bend: 0.2 })
  f.hover(14.3, '.tray-menu [data-m=open]')
  c.click(14.6, '.tray-menu [data-m=open]')

  f.at(14.7, () => {
    menuSet(false)
    winSet(true)
  })

  f.hover(14.8, '.tray-menu [data-m=open]', false)
  c.move(15.1, 1.0, '.oy-win [data-id=hero] .hc-text', { at: [0.6, 0.6] })
  f.at(16.0, () => X.history.card('hero').hover(true))
  c.move(17.0, 0.9, '.oy-win .lights i')
  f.at(17.3, () => X.history.card('hero').hover(false))
  c.click(18.0, '.oy-win .lights i')
  f.at(18.05, () => winSet(false))
  c.move(18.6, 1.0, '.tray')
  c.click(19.8, '.tray')
  f.at(19.85, () => menuSet(true))
  c.move(20.1, 0.45, '.tray-menu [data-m=open]', { bend: 0.2 })
  f.hover(20.5, '.tray-menu [data-m=open]')
  c.click(20.8, '.tray-menu [data-m=open]')

  f.at(20.9, () => {
    menuSet(false)
    winSet(true)
  })

  f.hover(21.0, '.tray-menu [data-m=open]', false)
  c.move(21.6, 1.3, [640, 470])

  return f.ready()
}
