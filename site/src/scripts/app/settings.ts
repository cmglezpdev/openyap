import { version } from '../../site'
import { I } from '../icons'

export const sc = (keys: string[]) => keys.map((k) => `<span class="keycap">${k}</span>`).join('')

export function settingsHTML() {
  return `<section class="set-sec"><h2>Hotkeys</h2><div class="igroup">
      <div class="srow"><div class="in"><div class="tx"><div class="tt">Toggle <span class="saved s-tog">${I('check')}Saved</span></div><p class="ds">Press once to start recording and again to stop.</p></div>
        <div class="ct"><span class="shortcut sc-toggle">${sc(['⌥ Option', 'D'])}</span><button class="btn ghost icon-sm">${I('x')}</button></div></div>
        <div class="msg s-msg" hidden>Press the shortcut, or Escape to cancel. Release a modifier on its own to use it alone.</div></div>
      <div class="srow"><div class="in"><div class="tx"><div class="tt">Hold</div><p class="ds">Record while you hold it. A tap shorter than 200 ms is ignored.</p></div>
        <div class="ct"><span class="shortcut">${sc(['Right ⌥ Option'])}</span><button class="btn ghost icon-sm">${I('x')}</button></div></div></div>
    </div></section>
    <section class="set-sec"><h2>Pill</h2><div class="igroup">
      <div class="srow"><div class="in"><div class="tx"><div class="tt">Position <span class="saved s-pos">${I('check')}Saved</span></div><p class="ds">Place the pill along the bottom of your main screen.</p></div>
        <div class="ct docks">${['left', 'center', 'right'].map((d) => `<button class="dock-opt press" data-dock="${d}" aria-checked="${d === 'center'}"><span class="scr"><i><b></b><b></b><b></b></i></span><span>${d[0].toUpperCase() + d.slice(1)}</span></button>`).join('')}</div></div></div>
      <div class="srow"><div class="in"><div class="tx"><div class="tt">Hide when idle <span class="saved s-hide">${I('check')}Saved</span></div><p class="ds">Show the pill only while you dictate. It hides again after the text is pasted.</p></div>
        <div class="ct"><button class="switch sw-hide" role="switch" aria-checked="false"></button></div></div></div>
    </div></section>
    <section class="set-sec s-projects"><h2>Projects</h2><div class="igroup">
      <div class="srow"><div class="in"><div class="tx"><div class="tt">Zed</div><p class="ds">Window title <span class="mark-p">openyap</span> — main.ts becomes the project openyap.</p></div>
        <div class="ct"><span class="pattern"><span class="tok p">{project}</span>—<span class="tok a">*</span></span></div></div></div>
      <div class="srow"><div class="in"><div class="tx" style="display:flex;align-items:center;gap:12px;color:var(--muted-foreground)">${I('plus')}<span style="color:var(--foreground)">Add rule</span></div></div></div>
    </div><p class="ds" style="margin-top:10px;font-size:12px;color:var(--muted-foreground)">VS Code, Cursor and Terminal report their project without a rule.</p></section>
    <section class="set-sec"><h2>About</h2><div class="igroup"><div class="srow"><div class="in"><div class="tx"><div class="tt">Version</div><p class="ds">OpenYap ${version}</p></div><div class="ct"><button class="btn outline sm">Check for updates</button></div></div></div></div></section>`
}
