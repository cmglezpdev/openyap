import { transcribe } from 'ai'
import type { TranscriptionModel } from 'ai'
import { providerTimeouts } from './constants'
import type { Transcriber, Transcription } from './provider'
import { readTranscriptionTokens } from './usage'

/** What a provider sent about a transcription besides its text. */
type Reported = { usage: unknown; metadata: unknown }

/** A transcription model that the AI SDK reaches. `cost` reads the USD cost from what the provider sent. */
export class SdkTranscriber implements Transcriber {
  constructor(
    private readonly model: TranscriptionModel,
    private readonly cost: (reported: Reported) => number | null = () => null,
  ) {}

  async transcribe(audio: Uint8Array): Promise<Transcription> {
    // The result of `transcribe` has no usage. Only the end event of the call carries the one the provider sent.
    let usage: unknown

    const result = await transcribe({
      model: this.model,
      audio,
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

    return {
      text: result.text,
      audioSeconds: seconds && seconds > 0 ? seconds : null,
      ...readTranscriptionTokens(usage),
      costUsd: this.cost({ usage, metadata: result.providerMetadata }),
    }
  }
}
