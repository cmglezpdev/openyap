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
    models?: unknown[]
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
    /** Answers 401 to any other key. The gateway catalog stays public, as on Vercel. */
    acceptedKey?: string
    /** Answers the model listing as OpenAI does for a restricted key that may not list models. */
    modelListing?: 'missing-scope'
    /** Each model listing waits for this before it answers. */
    beforeModels?: () => Promise<void>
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

    if (path.endsWith('/models')) await options.beforeModels?.()
    if (transcription) await new Promise((resolve) => setTimeout(resolve, transcription.delayMs))
    if (options.delay && request.method === 'POST')
      await new Promise((resolve) => setTimeout(resolve, options.delay))

    response.setHeader('Content-Type', 'application/json')

    if (
      options.acceptedKey !== undefined &&
      !(kind === 'gateway' && path.endsWith('/models')) &&
      request.headers.authorization !== `Bearer ${options.acceptedKey}`
    ) {
      response.statusCode = 401

      response.end(
        JSON.stringify({ error: { message: 'Invalid key', type: 'authentication_error' } }),
      )

      return
    }

    if (options.modelListing === 'missing-scope' && path.endsWith('/models')) {
      response.statusCode = 401

      response.end(
        JSON.stringify({
          error: {
            message:
              'You have insufficient permissions for this operation. Missing scopes: api.model.read.',
            type: 'invalid_request_error',
          },
        }),
      )

      return
    }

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
        JSON.stringify({
          data:
            options.models ??
            (kind === 'gateway'
              ? [
                  { id: 'openai/whisper-1', name: 'Whisper', type: 'transcription' },
                  { id: 'openai/gpt-4o-mini', name: 'Cleanup', type: 'language' },
                  { id: 'other', type: 'image' },
                ]
              : [{ id: 'whisper-1' }, { id: 'cleanup-model', name: 'Cleanup' }]),
        }),
      )
    } else if (path.endsWith('/credits') && kind === 'gateway') {
      response.end(JSON.stringify({ balance: '5.00', total_used: '0.00' }))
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
