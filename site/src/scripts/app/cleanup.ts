import { I } from '../icons'
import { heroHTML } from './model-shared'

export function cleanupHTML() {
  return `${heroHTML('google/gemini-2.5-flash-lite', 'Gemini 2.5 Flash Lite', '$0.10 / $0.40', 'Per million tokens, in and out', ['Gateway', '••••9f2c'])}
    <div class="card" style="margin-top:14px"><div class="panel-h" style="padding-bottom:12px"><span style="font-weight:500">Test the cleanup</span><button class="btn secondary sm press bench-run">${I('cleanup')}Test</button></div>
      <div class="bench" style="border-top:1px solid var(--border)"><div><span class="lbl">Sample</span>so um the release is moved to uh thursday and we should tell the team</div><div><span class="lbl">Result</span><span class="b-res" style="color:var(--muted-foreground)">Run a test to see the cleaned text.</span></div></div></div>
    <div class="card" style="margin-top:14px"><div class="panel-h" style="padding-bottom:12px"><span style="font-weight:500">Prompt</span><span class="badge outline" style="color:var(--muted-foreground)">Default</span></div>
      <div style="border-top:1px solid var(--border);padding:12px 14px;font:12px/19px var(--mono);color:var(--muted-foreground)">Clean up this dictation. Fix punctuation and capitalization.<br>Remove filler words. Keep the speaker's words and meaning.<br>Spell the words in the dictionary exactly as written.</div></div>`
}
