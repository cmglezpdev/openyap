import { I, logo } from '../icons'

export const heroHTML = (
  id: string,
  name: string,
  price: string,
  note: string,
  key: [string, string],
) => `<div class="card"><div class="mhero"><span class="lb">${logo(id)}</span><span class="who"><b>${name}</b><code>${id}</code></span><span class="price">${price}<small>${note}</small></span></div>
  <div class="mbar"><span class="keypick">${I('server')}${key[0]}<span class="dots">${key[1]}</span>${I('chevrons')}</span><span style="flex:1"></span><button class="btn ghost icon-sm">${I('refresh')}</button></div></div>`
