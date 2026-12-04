import type { Beat } from '../types'
import type { makeStage } from '../stage'
import { $, $$ } from '../ease'
import { clamp, E, replay } from '../ease'
import { I, logo } from '../icons'
import { Film } from '../film'
import { hudFilm, OPT_D } from '../pill'
import { seg, segSet } from '../app/shared'
import { metas, SKEL, footSkel } from '../app/history'
import { sc } from '../app/settings'

type Stage = ReturnType<typeof makeStage>
type Chapter = { page: string; dur: number; beats: Beat[]; build: (f: Film, S: Stage) => void }

export const CHAPTERS: Record<string, Chapter> = {
  pill: {
    page: 'history',
    dur: 15.5,
    beats: [
      [0, 'Press ⌥D and talk'],
      [4.4, 'Press again to transcribe, clean up and paste'],
      [7.9, 'The dictation is saved in History'],
      [9.6, 'Raw transcript shows what cleanup changed'],
    ],
    build(f, S) {
      const P = S.pill,
        c = f.cur.home(780, 560)

      const raw =
        'um so the pill should hide after it pastes and uh it should come back when I press the hotkey again'

      const clean =
        'The pill should hide after it pastes, and come back when I press the hotkey again.'

      const diff =
        '<del class="rm">um so the</del> <ins class="add">The</ins> pill should hide after it <del class="rm">pastes</del> <ins class="add">pastes,</ins> and <del class="rm">uh it should</del> come back when I press the hotkey <del class="rm">again</del> <ins class="add">again.</ins>'

      let card: ReturnType<Stage['history']['add']>

      hudFilm(f, S.hud, 0.8, OPT_D)
      f.at(0.95, () => P.set('recording'))
      f.span(0.95, 4.55, (_, __, p) => P.levels(0.95 + p * 3.6), E.lin)
      hudFilm(f, S.hud, 4.4, OPT_D)

      f.at(4.6, () => {
        P.set('transcribing')

        card = S.history.add({
          id: 'new',
          time: 'just now',
          status: 'Transcribing',
          busy: true,
          text: SKEL,
          foot: footSkel,
        })
      })

      f.at(6.0, () => {
        P.set('cleaning')
        card.status('Cleaning up', true)
        card.text(raw, true)
      })

      f.at(7.2, () => {
        P.set('pasting')
        card.status('Pasting', true)
        card.text(clean, true)
      })

      f.at(7.9, () => {
        P.set('idle')
        card.status('', false)
        card.text(clean)

        card.foot(
          metas({ words: 16, dur: '0:06', cost: '$0.0022', app: 'Cursor / openyap' }) +
            seg(
              [
                ['clean', 'Clean'],
                ['raw', 'Raw transcript', 'raw'],
              ],
              'clean',
            ),
        )
      })

      c.move(8.5, 1.0, '[data-id=new] [data-v=raw]')
      c.click(9.6, '[data-id=new] [data-v=raw]')
      f.at(9.65, () => card.raw(true, clean, diff))
      c.move(11.9, 0.7, '[data-id=new] [data-v=clean]')
      c.click(12.8, '[data-id=new] [data-v=clean]')
      f.at(12.85, () => card.raw(false, clean, diff))
      c.move(13.4, 1.2, [800, 590])
    },
  },
  analytics: {
    page: 'analytics',
    dur: 27,
    beats: [
      [0, 'Bars grow in for the last 30 days'],
      [2.7, 'Hover a day for its words, audio and cost'],
      [6.9, 'Chart the cost instead'],
      [8.9, 'Change the range: 7 days, then all time'],
      [17.4, 'A calendar of every active day'],
      [19.9, 'Which models did the work'],
      [22.6, 'Every request, with latency and cost'],
    ],
    build(f, S) {
      const A = S.analytics,
        c = f.cur.home(820, 520)

      f.reset(() => {
        A.shown = {}
      })

      A.count(f, 0.15, 1.5)
      A.grow(f, 0.2)

      const bar = (i: number) => `.chart .bar[data-i="${i}"]`

      c.move(1.7, 1.0, bar(10), { at: [0.5, 0.35] })
      f.at(2.7, () => A.track(S.root, true))
      c.move(3.1, 0.9, bar(14), { at: [0.5, 0.4], bend: 0.3 })
      c.move(4.3, 0.8, bar(22), { at: [0.5, 0.5], bend: 0.3 })
      c.move(5.3, 0.7, bar(26), { at: [0.5, 0.5], bend: 0.3 })

      f.at(6.1, () => {
        A.track(S.root, false)
        A.hover(-1)
      })

      c.move(6.1, 0.8, '.mopt[data-m=cost] .lab')
      f.hover(6.8, '.mopt[data-m=cost]')
      c.click(7.0, '.mopt[data-m=cost]')
      f.at(7.05, () => A.metric_('cost'))
      A.grow(f, 7.05, 'current')
      f.hover(7.6, '.mopt[data-m=cost]', false)
      // Range: 7 days
      c.move(8.1, 0.8, '.rp-btn')
      c.click(9.0, '.rp-btn')
      f.at(9.05, () => A.pop(true))
      c.move(9.4, 0.5, '.range-pop [data-r="7d"]', { bend: 0.2 })
      f.hover(9.85, '.range-pop [data-r="7d"]')
      c.click(10.1, '.range-pop [data-r="7d"]')

      f.at(10.15, () => {
        A.pop(false)
        A.range('7d')
      })

      f.hover(10.15, '.range-pop [data-r="7d"]', false)
      A.grow(f, 10.2)
      A.count(f, 10.2, 11.2, true)
      c.move(10.9, 0.8, bar(4), { at: [0.5, 0.5] })
      f.at(11.7, () => A.track(S.root, true))
      c.move(12.2, 0.6, bar(6), { at: [0.5, 0.5], bend: 0.2 })

      f.at(13.0, () => {
        A.track(S.root, false)
        A.hover(-1)
      })

      // Range: all time
      c.move(13.0, 0.8, '.rp-btn')
      c.click(13.9, '.rp-btn')
      f.at(13.95, () => A.pop(true))
      c.move(14.2, 0.5, '.range-pop [data-r="all"]', { bend: 0.2 })
      f.hover(14.65, '.range-pop [data-r="all"]')
      c.click(14.9, '.range-pop [data-r="all"]')

      f.at(14.95, () => {
        A.pop(false)
        A.range('all')
      })

      f.hover(14.95, '.range-pop [data-r="all"]', false)
      A.grow(f, 15.0)
      A.count(f, 15.0, 16.2, true)
      c.move(15.4, 0.8, '.mopt[data-m=words] .lab')
      c.click(16.3, '.mopt[data-m=words]')
      f.at(16.35, () => A.metric_('words'))
      A.grow(f, 16.35, 'current')
      c.move(16.7, 0.7, [860, 600])
      A.scroll(f, 17.4, 18.7, '.a-act')
      A.scroll(f, 19.9, 21.0, '.a-models')

      f.span(
        20.4,
        21.3,
        (p) =>
          $$('.bitem .track i', S.root).forEach(
            (i, k) =>
              (i.style.width = clamp(p * 1.15 - k * 0.05) * Number(i.dataset.share) * 100 + '%'),
          ),
        E.out,
      )

      c.move(20.9, 0.8, '.bitem[data-id="google/gemini-2.5-flash-lite"]', { at: [0.4, 0.45] })

      f.at(21.75, () => {
        $('.blist', S.root).classList.add('hovering')
        $('.bitem[data-id="google/gemini-2.5-flash-lite"]', S.root).classList.add('hover')
      })

      f.at(22.5, () => {
        $('.blist', S.root).classList.remove('hovering')
        $$('.bitem.hover', S.root).forEach((b) => b.classList.remove('hover'))
      })

      A.scroll(f, 22.6, 23.8, '.a-req')

      f.span(
        23.0,
        23.8,
        (p) =>
          $$('.a-req tbody tr', S.root).forEach(
            (r, k) => (r.style.opacity = String(clamp(p * 1.6 - k * 0.09))),
          ),
        E.lin,
      )

      c.move(23.6, 0.7, '.a-req tbody tr:nth-child(5)', { at: [0.42, 0.5] })
      f.hover(24.3, '.a-req tbody tr:nth-child(5)')
    },
  },
  dictionary: {
    page: 'dictionary',
    dur: 14.5,
    beats: [
      [0, 'Type a word and press Return'],
      [3.9, 'Dictate the way you talk'],
      [7.1, 'Cleanup reads your dictionary'],
      [9.3, '“super base” becomes Supabase'],
    ],
    build(f, S) {
      const D = S.dict,
        P = S.pill,
        c = f.cur.home(760, 520)

      const said = 'deploy the edge function to super base and check the logs'.split(' ')

      c.move(0.4, 0.9, '.dict-input', { at: [0.32, 0.5] })
      c.click(1.4, '.dict-input')
      f.at(1.45, () => D.focus(true))
      f.span(1.7, 2.45, (_, __, p) => D.text('Supabase'.slice(0, Math.round(p * 8))), E.lin)
      hudFilm(f, S.hud, 2.75, ['↩ Return'], 0.8)
      f.at(2.9, () => D.add('Supabase'))
      f.at(3.3, () => D.focus(false))
      c.move(3.2, 0.9, [790, 600])
      hudFilm(f, S.hud, 3.9, OPT_D)

      f.at(4.05, () => {
        P.set('recording')
        D.heard.classList.add('on')
      })

      f.span(4.05, 7.0, (_, __, p) => P.levels(4.05 + p * 3), E.lin)

      f.span(
        4.3,
        6.7,
        (_, __, p) => {
          const n = Math.round(p * said.length)

          $('.h-said', S.root).innerHTML = said
            .slice(0, n)
            .join(' ')
            .replace('super base', '<span class="hl">super base</span>')
            .replace(/super$/, '<span class="hl">super</span>')
        },
        E.lin,
      )

      hudFilm(f, S.hud, 6.9, OPT_D)
      f.at(7.05, () => P.set('transcribing'))
      f.at(8.1, () => P.set('cleaning'))

      f.at(9.05, () => {
        P.set('pasting')

        $('.h-pasted', S.root).innerHTML =
          'Deploy the edge function to <span class="strike">super base</span> <span class="ins" style="max-width:0">Supabase</span> and check the logs.'
      })

      f.span(9.3, 9.8, (p) => $('.h-pasted .strike', S.root)?.style.setProperty('--k', String(p)))

      f.span(9.85, 10.4, (p) => {
        const el = $('.h-pasted .ins', S.root)

        if (el) {
          el.style.maxWidth = p * 72 + 'px'
          el.style.padding = `0 ${p * 4}px`
        }
      })

      f.at(9.85, () => $('.wtag[data-w=Supabase]', S.root)?.classList.add('glow'))
      f.at(9.7, () => P.set('idle'))
      f.at(11.6, () => $('.wtag[data-w=Supabase]', S.root)?.classList.remove('glow'))
    },
  },
  history: {
    page: 'history',
    dur: 13.5,
    beats: [
      [0, 'You dictate, and the provider times out'],
      [5.0, 'The pill says so, and History keeps the audio'],
      [6.8, 'Retry when the provider answers'],
      [10.6, 'Copy the text and paste it yourself'],
    ],
    build(f, S) {
      const P = S.pill,
        c = f.cur.home(780, 560)

      const text = 'Move the standup to 10:30 and send the agenda to the team before then.'
      let card: ReturnType<Stage['history']['add']>

      hudFilm(f, S.hud, 0.6, OPT_D)
      f.at(0.75, () => P.set('recording'))
      f.span(0.75, 3.45, (_, __, p) => P.levels(0.75 + p * 2.7), E.lin)
      hudFilm(f, S.hud, 3.3, OPT_D)
      f.at(3.45, () => P.set('transcribing'))

      f.at(5.0, () => {
        P.set('idle')

        P.notice(
          'Transcription failed: the provider did not answer in 30 s. The audio is in History.',
        )

        card = S.history.add({
          id: 'fail',
          time: 'just now',
          status: '',
          text: '',
          dur: '0:05',
          app: 'Mail',
        })

        card.row(
          `<div class="alert">${I('alert')}Transcription failed: the provider did not answer in 30 s.</div><button class="btn outline sm press retry">${I('rotate')}Retry</button>`,
        )

        $('[data-id=fail] .hc-text', S.root).style.display = 'none'
      })

      c.move(5.7, 1.0, '[data-id=fail] .retry')
      c.click(6.8, '[data-id=fail] .retry')

      f.at(6.85, () => {
        P.notice(null)
        card.row(null)
        $('[data-id=fail] .hc-text', S.root).style.display = ''
        card.status('Transcribing', true)
        card.text(SKEL)
      })

      f.at(8.3, () => {
        card.status('Ready to copy')
        card.text(text)
        card.foot(metas({ words: 14, dur: '0:05', cost: '$0.0016', app: 'Mail' }))
      })

      c.move(9.0, 0.6, '[data-id=fail] .hc-text', { at: [0.55, 0.5] })
      f.at(9.5, () => card.hover(true))
      c.move(9.9, 0.5, '[data-id=fail] .cp')
      c.click(10.6, '[data-id=fail] .cp')

      f.at(10.65, () => {
        card.copied(true)
        card.status('Copied')
      })

      f.at(12.1, () => {
        card.copied(false)
        card.status('Ready to copy')
      })

      c.move(11.8, 0.9, [800, 590])
      f.at(12.0, () => card.hover(false))
    },
  },
  models: {
    page: 'keys',
    dur: 17,
    beats: [
      [0, 'Add a key for Vercel AI Gateway or any OpenAI-compatible server'],
      [6.6, 'Choose the speech to text model'],
      [10.2, 'Choose the cleanup model, then test it'],
      [13.9, 'You pay the provider directly'],
    ],
    build(f, S) {
      const c = f.cur.home(760, 520)

      c.move(0.4, 0.9, '.add-key')
      c.click(1.4, '.add-key')
      f.at(1.45, () => S.dialog(true))
      c.move(1.8, 0.6, '.d-seg [data-v=oc]')
      c.click(2.5, '.d-seg [data-v=oc]')

      f.at(2.55, () => {
        segSet($('.d-seg', S.root), 'oc')
        $('.d-url', S.root).style.display = ''
        replay($('.d-url', S.root), 'animate-title')
      })

      c.move(2.8, 0.5, '.f-name', { at: [0.3, 0.5] })
      c.click(3.35, '.f-name')

      f.at(3.4, () => {
        $('.f-name', S.root).classList.add('focus')
        $('.f-name .ph-text', S.root).style.display = 'none'
      })

      f.type(3.5, () => $('.f-name .v', S.root), 'OpenAI', 12)
      c.move(4.1, 0.4, '.f-key', { at: [0.3, 0.5] })
      c.click(4.55, '.f-key')

      f.at(4.6, () => {
        $('.f-name', S.root).classList.remove('focus')
        $('.f-key', S.root).classList.add('focus')
        $('.f-key .ph-text', S.root).style.display = 'none'
      })

      f.at(4.75, () => ($('.f-key .v', S.root).textContent = '•'.repeat(36)))
      c.move(5.1, 0.5, '.dialog .save')
      c.click(5.8, '.dialog .save')

      f.at(5.85, () => {
        S.dialog(false)

        $('.keylist', S.root).insertAdjacentHTML(
          'beforeend',
          `<div class="krow new"><span class="lb">${logo('openai')}</span><span class="who"><b>OpenAI</b><small>OpenAI-compatible · api.openai.com</small></span><span class="dots">••••3a1f</span><span class="badge done">${I('check')}Saved</span></div>`,
        )
      })

      c.move(6.4, 0.9, '.sb-link[data-to=speech]', { at: [0.35, 0.5] })
      f.hover(7.2, '.sb-link[data-to=speech]')
      c.click(7.4, '.sb-link[data-to=speech]')
      f.at(7.45, () => S.go('speech'))
      f.hover(7.45, '.sb-link[data-to=speech]', false)
      c.move(8.1, 0.8, '.mrow[data-id="openai/gpt-4o-mini-transcribe"]', { at: [0.3, 0.5] })
      f.hover(8.85, '.mrow[data-id="openai/gpt-4o-mini-transcribe"]')
      c.click(9.2, '.mrow[data-id="openai/gpt-4o-mini-transcribe"]')
      f.at(9.25, () => S.speech('openai/gpt-4o-mini-transcribe'))
      f.hover(9.9, '.mrow[data-id="openai/gpt-4o-mini-transcribe"]', false)
      c.move(9.9, 0.9, '.sb-link[data-to=cleanup]', { at: [0.35, 0.5] })
      c.click(10.9, '.sb-link[data-to=cleanup]')
      f.at(10.95, () => S.go('cleanup'))
      c.move(11.5, 0.8, '.bench-run')
      c.click(12.5, '.bench-run')

      f.at(12.55, () => {
        const r = $('.b-res', S.root)

        r.style.color = ''
        r.innerHTML = '<span class="text-shimmer">Cleaning up</span>'
      })

      f.at(13.8, () => {
        $('.b-res', S.root).innerHTML =
          '<span class="fade"><del class="rm">so um the</del> <ins class="add">The</ins> release is moved to <del class="rm">uh thursday</del> <ins class="add">Thursday,</ins> and we should tell the <del class="rm">team</del> <ins class="add">team.</ins></span>'
      })

      f.at(14.4, () => S.toast(`${logo('google')}<span>Cleaned in 0.94 s for $0.00004</span>`))
      f.at(16.6, () => S.toast(null))
      c.move(14.2, 0.9, [860, 600])
    },
  },
  settings: {
    page: 'settings',
    dur: 21,
    beats: [
      [0, 'Record a new hotkey'],
      [3.6, 'Move the pill left, center or right'],
      [8.0, 'Hide it until you talk'],
      [15.1, 'Window titles name your projects'],
      [16.6, 'Updates install from the sidebar'],
    ],
    build(f, S) {
      const P = S.pill,
        c = f.cur.home(820, 560),
        R = S.root

      const saved = (t: number, sel: string) => {
        f.at(t, () => replay($(sel, R), 'on'))
        f.at(t + 1.6, () => $(sel, R).classList.remove('on'))
      }

      c.move(0.4, 0.9, '.sc-toggle')
      c.click(1.4, '.sc-toggle')

      f.at(1.45, () => {
        const s = $('.sc-toggle', R)

        s.classList.add('listening')
        s.innerHTML = '<span class="text-shimmer">Press keys</span>'
        $('.s-msg', R).hidden = false
      })

      f.at(2.25, () => ($('.sc-toggle', R).innerHTML = sc(['⌥ Option'])))
      f.at(2.3, () => $$('.sc-toggle .keycap', R).forEach((k) => k.classList.add('down')))

      f.at(2.6, () => {
        $('.sc-toggle', R).innerHTML = sc(['⌥ Option', 'D'])
        $$('.sc-toggle .keycap', R).forEach((k) => k.classList.add('down'))
      })

      f.at(3.05, () => {
        $$('.sc-toggle .keycap', R).forEach((k) => k.classList.remove('down'))
        $('.sc-toggle', R).classList.remove('listening')
        $('.s-msg', R).hidden = true
      })

      saved(3.1, '.s-tog')

      const dock = (t: number, d: 'left' | 'center' | 'right') => {
        c.move(t, 0.65, `.dock-opt[data-dock=${d}] .scr`)
        f.hover(t + 0.55, `.dock-opt[data-dock=${d}]`)
        c.click(t + 0.8, `.dock-opt[data-dock=${d}]`)

        f.at(t + 0.85, () => {
          S.dock(d)
          P.dock(d)
        })

        f.hover(t + 1.1, `.dock-opt[data-dock=${d}]`, false)
      }

      dock(3.6, 'left')
      saved(4.45, '.s-pos')
      dock(5.1, 'right')
      dock(6.5, 'center')
      c.move(7.9, 0.7, '.sw-hide')
      c.click(8.7, '.sw-hide')

      f.at(8.75, () => {
        $('.sw-hide', R).setAttribute('aria-checked', 'true')
        P.hide(true)
      })

      saved(8.75, '.s-hide')
      c.move(9.0, 0.8, [610, 470])
      hudFilm(f, S.hud, 9.8, OPT_D)

      f.at(9.95, () => {
        P.hide(false)
        P.set('recording')
      })

      f.span(9.95, 11.6, (_, __, p) => P.levels(9.95 + p * 1.65), E.lin)
      hudFilm(f, S.hud, 11.45, OPT_D)
      f.at(11.6, () => P.set('transcribing'))
      f.at(12.4, () => P.set('pasting'))
      f.at(12.9, () => P.set('idle'))
      f.at(13.3, () => P.hide(true))
      c.move(13.6, 0.8, '.sw-hide')
      c.click(14.5, '.sw-hide')

      f.at(14.55, () => {
        $('.sw-hide', R).setAttribute('aria-checked', 'false')
        P.hide(false)
      })

      f.span<{ to: number }>(
        15.1,
        16.3,
        (p, it) => {
          const page = $('[data-page=settings]', R)

          if (!it.c)
            it.c = {
              to: Math.min(
                $('.s-projects', R).offsetTop - 8,
                page.scrollHeight - page.clientHeight,
              ),
            }

          page.scrollTop = p * it.c.to
          $('.ph', R).classList.toggle('scrolled', page.scrollTop > 2)
        },
        E.io,
      )

      c.move(15.0, 1.0, '.s-projects .pattern', { at: [0.3, 0.5] })

      f.at(16.6, () => {
        const u = $('.update-btn', R)

        u.hidden = false
        replay(u, 'popup-in')
      })

      c.move(16.8, 0.9, '.update-btn')
      c.click(17.9, '.update-btn')

      f.at(17.95, () => {
        const p = $('.upd-pop', R)

        p.hidden = false
        replay(p, 'popup-in')
      })

      c.move(18.4, 0.8, '.upd-pop .btn')
      f.hover(19.2, '.upd-pop .btn')
    },
  },
}

export function chapterFilm(id: string, S: Stage) {
  const def = CHAPTERS[id]
  const f = new Film(id, S.root, def.dur)

  f.beats = def.beats

  f.reset((instant) => {
    S.reset()
    S.pill.reset()
    S.hud.classList.remove('on')
    S.root.onCursor = null
    S.go(def.page, !instant)
  })

  def.build(f, S)

  return f.ready()
}
