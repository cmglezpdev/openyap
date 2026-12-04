import { logo } from '../icons'
import { seg } from './shared'

export function keysHTML() {
  return `<div class="card keylist" style="padding:0">
      <div class="krow"><span class="lb">${logo('vercel')}</span><span class="who"><b>Gateway</b><small>Vercel AI Gateway</small></span><span class="dots">••••9f2c</span><span class="badge secondary">Speech, Cleanup</span></div>
    </div>`
}

export const DIALOG = `<div class="scrim"></div><div class="dialog" role="dialog">
  <h3>Add a key</h3><p>Keys stay in the macOS keychain on this Mac.</p>
  ${seg(
    [
      ['gw', 'Vercel AI Gateway'],
      ['oc', 'OpenAI-compatible'],
    ],
    'gw',
    'd-seg',
  )}
  <div class="field d-url" style="display:none"><label>Server URL</label><div class="input mono">https://api.openai.com/v1</div></div>
  <div class="field"><label>Name</label><div class="input f-name"><span class="v"></span><span class="ph-text">Personal</span></div></div>
  <div class="field"><label>Key</label><div class="input mono f-key"><span class="v"></span><span class="ph-text">Paste the key</span></div></div>
  <div class="dfoot"><button class="btn ghost">Cancel</button><button class="btn default press save">Save key</button></div>
</div>`
