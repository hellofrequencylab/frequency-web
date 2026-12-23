// A network double. It wraps any fetch-shaped handler and can go offline, drop a request before the
// server sees it, or drop the reply after the server has already acted. That last one is the case
// that makes a client retry something that worked.
//
// The replay queue belongs to this double. It is NOT the app's own offline support: it proves that
// an endpoint is safe to replay, not that a screen queues anything.

export type FetchLike = (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>

type Fault = 'request' | 'reply'

interface TransportDouble {
  fetch: FetchLike
  goOffline(): void
  goOnline(): void
  /** The next request never reaches the server. */
  loseNextRequest(): void
  /** The server handles the next request, then the reply is lost. */
  loseNextReply(): void
  /** Send now, or hold for replay when the network fails. Null means it was queued. */
  sendOrQueue(url: string, init?: RequestInit): Promise<Response | null>
  queued(): number
  /** Send what was held, oldest first. Stops at the first network failure and keeps the rest. */
  replay(): Promise<Response[]>
  /** Requests the server really handled, in order. */
  readonly delivered: readonly string[]
}

export function createTransport(server: FetchLike): TransportDouble {
  const faults: Fault[] = []
  const delivered: string[] = []
  const queue: { url: string; init?: RequestInit }[] = []
  let online = true

  const send: FetchLike = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (!online) throw new TypeError('fetch failed (transport double: offline)')
    const fault = faults.shift()
    if (fault === 'request') throw new TypeError('fetch failed (transport double: request lost)')
    const method = init?.method ?? (input instanceof Request ? input.method : 'GET')
    const reply = await server(input, init)
    delivered.push(`${method} ${url}`)
    if (fault === 'reply') throw new TypeError('fetch failed (transport double: reply lost)')
    return reply
  }

  return {
    fetch: send,
    goOffline: () => { online = false },
    goOnline: () => { online = true },
    loseNextRequest: () => { faults.push('request') },
    loseNextReply: () => { faults.push('reply') },
    async sendOrQueue(url, init) {
      try {
        return await send(url, init)
      } catch (error) {
        if (!(error instanceof TypeError)) throw error
        queue.push({ url, init })
        return null
      }
    },
    queued: () => queue.length,
    async replay() {
      const replies: Response[] = []
      while (queue.length > 0) {
        const next = queue[0]!
        try {
          replies.push(await send(next.url, next.init))
        } catch (error) {
          if (error instanceof TypeError) break
          throw error
        }
        queue.shift()
      }
      return replies
    },
    delivered,
  }
}
