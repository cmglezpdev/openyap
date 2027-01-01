import { transcribe } from 'ai'
import type { TranscriptionModel } from 'ai'
import { providerLimits, providerTimeouts } from './constants'
import type { Transcriber, Transcription, TranscriptionInput } from './provider'
import { readTranscriptionTokens } from './usage'

/** What a provider sent about a transcription besides its text. */
type Reported = { usage: unknown; metadata: unknown }

const separator = ', '

// Whisper drops the start of a prompt that is too long, so the first words go last.
const promptOf = (words: readonly string[]) => words.toReversed().join(separator)

/** The request option that carries the dictionary words. Each lab has its own, and ignores or refuses the others. */
const vocabularies = {
  prompt: (words: string[]) => ({ openai: { prompt: promptOf(words) } }),
  // OpenAI refuses the whole request when a keyword holds one of these characters.
  keywords: (words: string[]) => ({
    openai: { keywords: words.filter((word) => !/[<>\r\n]/.test(word)) },
  }),
  customVocabulary: (words: string[]) => ({ google: { customVocabulary: words } }),
  contextBias: (words: string[]) => ({ mistral: { contextBias: words } }),
  none: () => undefined,
}

type Vocabulary = keyof typeof vocabularies

/** gpt-4o-transcribe refuses `keywords`, and gpt-transcribe misses most words of a `prompt`. */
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
    const words = fitting(dictionary)
    const providerOptions = words.length > 0 ? vocabularies[this.vocabulary](words) : undefined

    // The result of `transcribe` has no usage. Only the end event of the call carries the one the provider sent.
    let usage: unknown

    const result = await transcribe({
      model: this.model,
      audio,
      ...(providerOptions && { providerOptions }),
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
    const echoed =
      this.vocabulary === 'prompt' && words.length > 1 && result.text.trim() === promptOf(words)

    return {
      text: echoed ? '' : result.text,
      audioSeconds: seconds && seconds > 0 ? seconds : null,
      ...readTranscriptionTokens(usage),
      costUsd: this.cost({ usage, metadata: result.providerMetadata }),
    }
  }
}
