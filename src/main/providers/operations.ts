import { generateText, transcribe as sdkTranscribe } from 'ai'
import type { ModelMessage } from 'ai'
import type { ProviderClient } from './index'

export type CleanupInput = { rawText: string; prompt: string; dictionary: readonly string[] }

export function buildCleanupMessages({ rawText, prompt, dictionary }: CleanupInput): ModelMessage[] {
  const spelling = dictionary.length ? `\nSpell these dictionary words exactly as written: ${JSON.stringify(dictionary)}` : ''
  return [{ role: 'system', content: `${prompt}${spelling}` }, { role: 'user', content: rawText }]
}

export async function transcribe(client: ProviderClient, model: string, audio: Uint8Array): Promise<string> {
  return (await sdkTranscribe({ model: client.transcriptionModel(model), audio, maxRetries: 0, abortSignal: AbortSignal.timeout(120_000) })).text
}

export async function clean(client: ProviderClient, model: string, input: CleanupInput): Promise<string> {
  return (await generateText({ model: client.languageModel(model), messages: buildCleanupMessages(input), allowSystemInMessages: true, maxRetries: 0, abortSignal: AbortSignal.timeout(120_000) })).text
}
