// What a wizard says when the browser never got an answer. Each browser words that failure its own way,
// and an uncaught one replaced the whole wizard, with everything typed in it, by an error page.

export const CONNECTION_LOST = 'We could not reach Frequency. Check your connection and try again.'

const NO_ANSWER = /failed to fetch|load failed|networkerror|network request failed|unexpected response was received/i

export function isConnectionLost(e: unknown): boolean {
  return e instanceof Error && NO_ANSWER.test(e.message)
}

/** For `.catch()`: shows the plain line and carries on. Anything else, a redirect included, passes through. */
export function tellConnectionLost(tell: (message: string) => void) {
  return (e: unknown): undefined => {
    if (!isConnectionLost(e)) throw e
    tell(CONNECTION_LOST)
    return undefined
  }
}
