import { I, logo } from '../icons'

export const SPEECH_MODELS = [
  ['openai/gpt-4o-mini-transcribe', 'GPT-4o mini Transcribe', '$0.003 / min'],
  ['openai/whisper-1', 'Whisper', '$0.006 / min'],
  ['openai/gpt-4o-transcribe', 'GPT-4o Transcribe', '$0.006 / min'],
  ['assemblyai/universal-2', 'Universal 2', 'No price listed'],
  ['fish-audio/transcribe-2-pro', 'Transcribe 2 Pro', 'No price listed'],
]

export function speechHTML() {
  return `<div class="m-hero"></div>
    <div style="display:flex;gap:8px;margin:14px 0 10px"><span class="search">${I('search')}Search or type a model id</span><button class="btn outline">${I('dollar')}Lowest price${I('chevrons')}</button></div>
    <div class="chips"><span class="chip">${logo('openai')}OpenAI</span><span class="chip">${logo('assemblyai')}AssemblyAI</span><span class="chip">${logo('fish-audio')}Fish Audio</span></div>
    <div class="card mlist" style="margin-top:12px"><div class="lh"><span>5 models</span><span>Price</span></div>
    ${SPEECH_MODELS.map(([id, n, p]) => `<div class="mrow" data-id="${id}"><span class="lb">${logo(id)}</span><span style="display:grid"><span>${n}</span><code style="font-size:11px;color:var(--muted-foreground)">${id}</code></span><span class="pr">${p}</span><span class="check">${I('check')}</span></div>`).join('')}</div>`
}
