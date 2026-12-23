// Weak signal at a stop (Path B Hunts rehearsal). The confirm form posts a server action; when the phone
// has no connection the call itself fails before the server answers, and without this the page would fall
// to the error screen and lose the typed code. This turns that one failure into a plain state the form
// shows. Trying again is safe: the server keys a confirmation on the player, the run and the stop
// (app/(main)/hunts/[slug]/play/actions.ts), so a request that did arrive and a retry credit once.
import type { ClaimStopState } from '@/app/(main)/hunts/[slug]/play/actions'

export const NO_SIGNAL_MESSAGE = 'No signal right now, so this stop is not confirmed yet. Your code is still here. Try again when you are back online. Trying again never counts a stop twice.'

type ClaimAction = (previous: ClaimStopState, formData: FormData) => Promise<ClaimStopState>

/** Next's own control flow (a redirect, a not-found) travels as a thrown error with a digest. It is not a lost signal. */
const isFrameworkSignal = (err: unknown): boolean =>
  typeof err === 'object' && err !== null && typeof (err as { digest?: unknown }).digest === 'string' && (err as { digest: string }).digest.startsWith('NEXT_')

/** The same action, except that a call that never reached the server answers with the no-signal state. */
export function withSignalRecovery(action: ClaimAction): ClaimAction {
  return async (previous, formData) => {
    try {
      return await action(previous, formData)
    } catch (err) {
      if (isFrameworkSignal(err)) throw err
      return { status: 'error', message: NO_SIGNAL_MESSAGE, ...(previous.askAnswer ? { askAnswer: true } : {}) }
    }
  }
}
