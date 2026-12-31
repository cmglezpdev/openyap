import { transcribe } from 'ai'
import type { TranscriptionModel } from 'ai'
import { providerLimits, providerTimeouts } from './constants'
import type { Transcriber, Transcription, TranscriptionInput } from './provider'
import { readTranscriptionTokens } from './usage'

/** What a provider sent about a transcription besides its text. */
type Reported = { usage: unknown; metadata: unknown }

const separator = ', '

/**
 * The request field that carries the dictionary words. gpt-4o-transcribe refuses `keywords`, and
 * gpt-transcribe misses most words of a `prompt`.
 */
type Vocabulary = 'prompt' | 'keywords' | 'none'

export function openAIVocabulary(model: string): Vocabulary {
  if (model.includes('-diarize')) return 'none'

  return model.startsWith('gpt-transcribe') ? 'keywords' : 'prompt'
}

/** The first words of the dictionary that fit. The ones past the limit reach only the cleanup model. */
function fitting(words: readonly string[]): string[] {
  const fits: string[] = []
  let length = 0

  for (const word of words) {
    length += word.length + separator.length

    if (length > providerLimits.vocabularyLength) break

    fits.push(word)
  }

  return fits
}

/** A transcription model that the AI SDK reaches. `cost` reads the USD cost from what the provider sent. */
export class SdkTranscriber implements Transcriber {
  constructor(
    private readonly model: TranscriptionModel,
    private readonly vocabulary: Vocabulary,
    private readonly cost: (reported: Reported) => number | null = () => null,
  ) {}

  async transcribe({ audio, dictionary }: TranscriptionInput): Promise<Transcription> {
    const words = this.vocabulary === 'none' ? [] : fitting(dictionary)
    // Whisper drops the start of a prompt that is too long, so the first words go last.
    const prompt = words.toReversed().join(separator)
    // OpenAI refuses the whole request when a keyword holds one of these characters.
    const keywords = words.filter((word) => !/[<>\r\n]/.test(word))
    const openai = this.vocabulary === 'keywords' ? { keywords } : { prompt }

    // The result of `transcribe` has no usage. Only the end event of the call carries the one the provider sent.
    let usage: unknown

    const result = await transcribe({
      model: this.model,
      audio,
      ...(words.length > 0 && { providerOptions: { openai } }),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(providerTimeouts.operationMs),
      telemetry: {
        integrations: {
          onEnd(event) {
            if ('usage' in event) usage = event.usage
          },
        },
      },
    })

    const seconds = result.durationInSeconds
    // gpt-4o-transcribe answers a recording without speech with its prompt. One word may be a real dictation.
    const echoed = words.length > 1 && result.text.trim() === prompt

    return {
      text: echoed ? '' : result.text,
      audioSeconds: seconds && seconds > 0 ? seconds : null,
      ...readTranscriptionTokens(usage),
      costUsd: this.cost({ usage, metadata: result.providerMetadata }),
    }
  }
}
