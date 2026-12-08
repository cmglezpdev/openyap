/** A response that was not OK. `body` holds the text of a 401 or 403, and is empty for any other status. */
export class HttpStatusError extends Error {
  constructor(
    readonly status: number,
    readonly body: string,
  ) {
    super(`HTTP ${status}`)
  }
}

export class HttpTimeoutError extends Error {
  constructor(readonly timeoutMs: number) {
    super(`No answer after ${timeoutMs} ms`)
  }
}

type Request = { headers?: Record<string, string> }

// Only a refusal has a reason worth reading. Any other body is dropped, so a slow one cannot hold the answer.
async function failure(response: Response): Promise<HttpStatusError> {
  const { status } = response

  if (status === 401 || status === 403) return new HttpStatusError(status, await response.text())

  await response.body?.cancel()

  return new HttpStatusError(status, '')
}

export const bearer = (token: string) => ({ Authorization: `Bearer ${token}` })

/**
 * GET requests that give up after `timeoutMs`, the body included. `fetch` is the one place that
 * reaches the network, so another client or a test server goes in there.
 */
export function createHttp({
  timeoutMs,
  fetch = (input, init) => globalThis.fetch(input, init),
}: {
  timeoutMs: number
  fetch?: typeof globalThis.fetch
}) {
  async function get<T>(
    url: string,
    { headers }: Request,
    read: (response: Response) => Promise<T>,
  ): Promise<T> {
    const signal = AbortSignal.timeout(timeoutMs)

    try {
      const response = await fetch(url, { headers, signal })

      if (!response.ok) throw await failure(response)

      return await read(response)
    } catch (error) {
      if (signal.aborted) throw new HttpTimeoutError(timeoutMs)

      throw error
    }
  }

  return {
    /** The JSON body of an OK response. */
    getJson: (url: string, request: Request = {}): Promise<unknown> =>
      get(url, request, (response) => response.json()),
    /** Resolves for an OK response, and leaves its body unread. */
    get: (url: string, request: Request = {}): Promise<void> =>
      get(url, request, async (response) => {
        await response.body?.cancel()
      }),
  }
}
