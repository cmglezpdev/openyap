import { createServer } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import type { ProviderKind } from '@shared/settings'

export type ProviderRequest = {
  path: string
  method: string | undefined
  headers: IncomingHttpHeaders
  body: string
}

export async function providerServer(
  kind: ProviderKind,
  options: {
    transcriptionCost?: number | string | null
    cleanupCost?: number | string | null
    audioSeconds?: number | null
    error?: string
    transcriptionError?: string
    cleanupError?: string
    delay?: number
    rawText?: string
    finalText?: string
    transcriptions?: { text: string; delayMs: number }[]
  } = {},
) {
  const requests: ProviderRequest[] = []
  const completedTranscriptions: number[] = []
  let transcriptionCount = 0

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []

    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const path = request.url ?? ''
    const transcriptionIndex = path.endsWith('/audio/transcriptions') ? transcriptionCount++ : null

    const transcription =
      transcriptionIndex === null ? undefined : options.transcriptions?.[transcriptionIndex]

    requests.push({
      path,
      method: request.method,
      headers: request.headers,
      body: Buffer.concat(chunks).toString('utf8'),
    })

    if (transcription) await new Promise((resolve) => setTimeout(resolve, transcription.delayMs))
    if (options.delay && request.method === 'POST')
      await new Promise((resolve) => setTimeout(resolve, options.delay))

    response.setHeader('Content-Type', 'application/json')

    const error =
      options.error ??
      (path.endsWith('/audio/transcriptions') || path.endsWith('/transcription-model')
        ? options.transcriptionError
        : path.endsWith('/chat/completions') || path.endsWith('/language-model')
          ? options.cleanupError
          : undefined)

    if (error) {
      response.statusCode = 400
      response.end(JSON.stringify({ error: { message: error, type: 'invalid_request_error' } }))

      return
    }
    if (path.endsWith('/models')) {
      response.end(
        JSON.stringify({ data: [{ id: 'whisper-1' }, { id: 'cleanup-model', name: 'Cleanup' }] }),
      )
    } else if (path.endsWith('/config')) {
      response.end(
        JSON.stringify({
          models: [
            {
              id: 'openai/whisper-1',
              name: 'Whisper',
              modelType: 'transcription',
              specification: {
                specificationVersion: 'v4',
                provider: 'openai',
                modelId: 'whisper-1',
              },
            },
            {
              id: 'openai/gpt-4o-mini',
              name: 'Cleanup',
              modelType: 'language',
              specification: {
                specificationVersion: 'v4',
                provider: 'openai',
                modelId: 'gpt-4o-mini',
              },
            },
            {
              id: 'other',
              name: 'Other',
              modelType: 'image',
              specification: { specificationVersion: 'v4', provider: 'other', modelId: 'other' },
            },
          ],
        }),
      )
    } else if (path.endsWith('/audio/transcriptions') || path.endsWith('/transcription-model')) {
      if (transcriptionIndex !== null) completedTranscriptions.push(transcriptionIndex + 1)

      response.end(
        JSON.stringify({
          text: transcription?.text ?? options.rawText ?? 'hello open yap',
          language: 'en',
          durationInSeconds: options.audioSeconds === undefined ? 1 : options.audioSeconds,
          duration: options.audioSeconds === undefined ? 1 : options.audioSeconds,
          usage: { input_tokens: 12, output_tokens: 3 },
          ...(options.transcriptionCost == null
            ? {}
            : { providerMetadata: { gateway: { cost: options.transcriptionCost } } }),
          segments: [],
        }),
      )
    } else if (path.endsWith('/chat/completions')) {
      response.end(
        JSON.stringify({
          id: 'chat-1',
          created: 1,
          model: 'cleanup-model',
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: options.finalText ?? 'Hello OpenYap.' },
              finish_reason: 'stop',
            },
          ],
          usage: { prompt_tokens: 10, completion_tokens: 3, total_tokens: 13 },
        }),
      )
    } else if (path.endsWith('/language-model') && kind === 'gateway') {
      response.end(
        JSON.stringify({
          content: [{ type: 'text', text: options.finalText ?? 'Hello OpenYap.' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: { inputTokens: { total: 10 }, outputTokens: { total: 3 } },
          warnings: [],
          ...(options.cleanupCost == null
            ? {}
            : { providerMetadata: { gateway: { cost: options.cleanupCost } } }),
        }),
      )
    } else {
      response.statusCode = 404
      response.end(JSON.stringify({ error: { message: `Unexpected path ${path}` } }))
    }
  })

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve)
  })

  const address = server.address()

  if (!address || typeof address === 'string') throw new Error('Missing test server address')

  return {
    completedTranscriptions,
    url: `http://127.0.0.1:${address.port}`,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  }
}
