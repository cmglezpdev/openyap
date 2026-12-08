import { createServer } from 'node:http'
import type { IncomingHttpHeaders } from 'node:http'
import type { ProviderKind } from '@shared/providers'

// The verify driver loads this file with plain Node, which cannot resolve @shared at runtime.
const hosted = (kind: ProviderKind) => kind !== 'openai-compatible'

// A hosted adapter takes no URL, so a test sends the requests for its address to the local server.
const hostedApi =
  /^https:\/\/(?:ai-gateway\.vercel\.sh\/(?:v1|v\d+\/ai)|openrouter\.ai\/api\/v1)(?=[/?]|$)/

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
    /** OpenRouter lists its speech models apart, at /models?output_modalities=transcription. */
    transcriptionModels?: unknown[]
    /** The cost each provider reports where it reports one. A test may send a value that is not a cost. */
    transcriptionCost?: unknown
    cleanupCost?: unknown
    /** The provider metadata of a gateway response, in place of the one that holds the cost. */
    gatewayMetadata?: unknown
    audioSeconds?: number | null
    error?: string
    transcriptionError?: string
    cleanupError?: string
    delay?: number
    rawText?: string
    finalText?: string
    transcriptions?: { text: string; delayMs: number }[]
    /** Answers 401 to any other key. A hosted catalog stays public, as on Vercel and OpenRouter. */
    acceptedKey?: string
    /** Answers the model listing as OpenAI does for a restricted key that may not list models. */
    modelListing?: 'missing-scope'
  } = {},
) {
  const requests: ProviderRequest[] = []
  const completedTranscriptions: number[] = []
  let transcriptionCount = 0

  const server = createServer(async (request, response) => {
    const chunks: Buffer[] = []

    for await (const chunk of request) chunks.push(Buffer.from(chunk))
    const path = request.url ?? ''
    const [route = '', query = ''] = path.split('?')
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

    if (
      options.acceptedKey !== undefined &&
      !(hosted(kind) && route.endsWith('/models')) &&
      request.headers.authorization !== `Bearer ${options.acceptedKey}`
    ) {
      response.statusCode = 401

      response.end(
        JSON.stringify({ error: { message: 'Invalid key', type: 'authentication_error' } }),
      )

      return
    }

    if (options.modelListing === 'missing-scope' && route.endsWith('/models')) {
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
    if (route.endsWith('/models') && kind === 'openrouter') {
      const speech = new URLSearchParams(query).get('output_modalities') === 'transcription'

      response.end(
        JSON.stringify({
          data: speech
            ? (options.transcriptionModels ?? [
                {
                  id: 'openai/whisper-1',
                  name: 'OpenAI: Whisper',
                  created: 1677610602,
                  pricing: { prompt: '0.0001', completion: '0' },
                },
              ])
            : (options.models ?? [
                {
                  id: 'openai/gpt-4o-mini',
                  name: 'OpenAI: GPT-4o-mini',
                  created: 1721260800,
                  context_length: 128000,
                  pricing: { prompt: '0.00000015', completion: '0.0000006' },
                },
              ]),
        }),
      )
    } else if (route.endsWith('/models')) {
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
    } else if (path.endsWith('/key') && kind === 'openrouter') {
      response.end(
        JSON.stringify({ data: { label: 'sk-or-v1-fix...ture', usage: 0, limit: null } }),
      )
    } else if (path.endsWith('/audio/transcriptions') || path.endsWith('/transcription-model')) {
      if (transcriptionIndex !== null) completedTranscriptions.push(transcriptionIndex + 1)

      response.end(
        JSON.stringify({
          text: transcription?.text ?? options.rawText ?? 'hello open yap',
          language: 'en',
          durationInSeconds: options.audioSeconds === undefined ? 1 : options.audioSeconds,
          duration: options.audioSeconds === undefined ? 1 : options.audioSeconds,
          usage: {
            input_tokens: 12,
            output_tokens: 3,
            // OpenRouter reports the cost in the usage of the response. Another server may report one too.
            ...(kind !== 'gateway' &&
              options.transcriptionCost != null && { cost: options.transcriptionCost }),
          },
          ...(kind === 'gateway' &&
            (options.gatewayMetadata !== undefined
              ? { providerMetadata: options.gatewayMetadata }
              : options.transcriptionCost != null && {
                  providerMetadata: { gateway: { cost: options.transcriptionCost } },
                })),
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
          usage: {
            prompt_tokens: 10,
            completion_tokens: 3,
            total_tokens: 13,
            ...(kind === 'openrouter' &&
              options.cleanupCost != null && { cost: options.cleanupCost }),
          },
        }),
      )
    } else if (path.endsWith('/language-model') && kind === 'gateway') {
      response.end(
        JSON.stringify({
          content: [{ type: 'text', text: options.finalText ?? 'Hello OpenYap.' }],
          finishReason: { unified: 'stop', raw: 'stop' },
          usage: { inputTokens: { total: 10 }, outputTokens: { total: 3 } },
          warnings: [],
          ...(options.gatewayMetadata !== undefined
            ? { providerMetadata: options.gatewayMetadata }
            : options.cleanupCost == null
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

  const url = `http://127.0.0.1:${address.port}`

  return {
    completedTranscriptions,
    url,
    /** Sends a request for the address of a hosted provider to this server. */
    fetch: ((input, init) =>
      fetch(String(input).replace(hostedApi, url), init)) satisfies typeof fetch,
    requests,
    close: () =>
      new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      }),
  }
}
