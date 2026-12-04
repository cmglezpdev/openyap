export type CardMeta = { words?: number; dur?: string; cost?: string; app?: string }

export type CardEntry = CardMeta & {
  id: string
  time: string
  text: string
  busy?: boolean
  status?: string
  foot?: string
  diff?: string
}

import { $ } from '../ease'
import { I } from '../icons'
import { seg, segSet, fixSegs } from './shared'

export const meta = (icon: string, text: string) => `<span class="meta">${I(icon)}${text}</span>`

export const metas = (e: CardMeta) =>
  [
    e.words && meta('text', e.words + ' words'),
    e.dur && meta('speech', e.dur),
    e.cost && meta('dollar', e.cost),
    e.app && meta('appwin', e.app),
  ]
    .filter(Boolean)
    .join('')

export const SKEL =
  '<span class="skel" style="width:94%;margin:5px 0 9px"></span><span class="skel" style="width:58%;margin-bottom:4px"></span>'

export const footSkel =
  '<span class="skel" style="width:52px;height:10px"></span><span class="skel" style="width:30px;height:10px"></span><span class="skel" style="width:84px;height:10px"></span>'

export function cardHTML(e: CardEntry) {
  return `<li class="citem" data-id="${e.id}"><div class="card hcard">
    <div class="hc-body">
      <div class="hc-top"><time>${e.time}</time><span class="st${e.busy ? ' text-shimmer' : ''}">${e.status || ''}</span></div>
      <div class="hc-acts"><button class="btn ghost icon-sm press cp">${I('copy')}</button><button class="btn ghost icon-sm">${I('dots')}</button></div>
      <div class="hc-text${e.busy && e.text !== SKEL ? ' busy' : ''}">${e.text}</div>
      <div class="hc-legend" hidden><del class="rm">removed</del><ins class="add">added</ins></div>
      <div class="hc-row" hidden></div>
    </div>
    <div class="hc-foot">${e.foot ?? metas(e)}${
      e.diff
        ? seg(
            [
              ['clean', 'Clean'],
              ['raw', 'Raw transcript', 'raw'],
            ],
            'clean',
          )
        : ''
    }</div>
  </div></li>`
}

export const BASE_CARDS = [
  {
    id: 'b1',
    time: '9:12 AM',
    text: 'Ship it once the release notes read well. Keep the changelog to three bullets at most.',
    words: 16,
    dur: '0:07',
    cost: '$0.0021',
    app: 'Slack',
    diff: 'x',
  },
  {
    id: 'b2',
    time: '8:47 AM',
    text: 'Can you check why the pill stays visible after a cancelled recording? Start with the reducer and its tests.',
    words: 19,
    dur: '0:09',
    cost: '$0.0025',
    app: 'Cursor / openyap',
    diff: 'x',
  },
  {
    id: 'b3',
    time: '8:30 AM',
    text: 'Reply to Ana: yes, Thursday works. I will bring the numbers from the analytics page.',
    words: 15,
    dur: '0:06',
    cost: '$0.0019',
    app: 'Mail',
    diff: 'x',
  },
]

export function card(li: HTMLElement) {
  const c = $('.card', li),
    st = $('.st', li),
    tx = $('.hc-text', li),
    lg = $('.hc-legend', li),
    row = $('.hc-row', li),
    foot = $('.hc-foot', li)

  return {
    li,
    status(text: string, busy = false) {
      st.textContent = text
      st.classList.toggle('text-shimmer', !!busy)
    },
    text(html: string, busy = false) {
      tx.innerHTML = `<span class="fade">${html}</span>`
      tx.classList.toggle('busy', !!busy)
    },
    raw(on: boolean, clean: string, diff: string) {
      c.classList.toggle('raw', on)
      segSet($('.seg', li), on ? 'raw' : 'clean')
      tx.innerHTML = `<span class="fade">${on ? diff : clean}</span>`
      lg.hidden = !on
    },
    row(html: string | null) {
      row.hidden = !html
      row.innerHTML = html || ''
    },
    foot(html: string) {
      foot.innerHTML = html
      fixSegs(foot)
    },
    hover(on: boolean) {
      c.classList.toggle('hover', on)
    },
    copied(on: boolean) {
      $('.cp', li).innerHTML = I(on ? 'check' : 'copy')
      $('.hc-acts', li).classList.toggle('show', on)
    },
  }
}
