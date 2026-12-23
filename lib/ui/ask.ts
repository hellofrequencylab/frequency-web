// ONE WAY TO ASK (LIVE-4764). Ninety-odd places asked "are you sure?" with the browser's own grey box, which
// ignores the design, cannot name its button, and on a phone reads as an error. These three functions ask in
// the house dialog instead. They are plain promises so a click handler stays one line:
//
//   if (!(await askConfirm('Delete this code? Its scan history goes too.'))) return
//
// The question is the first sentence; whatever follows it becomes the smaller line under it. The button is named
// after the question's own verb ("Delete", "Remove"), never "OK".
//
// Where no host is mounted (a public page, a unit test) they fall back to the browser's box, so an ask can
// never silently answer itself.

export interface AskOptions {
  /** The confirm button. Defaults to the question's own verb. */
  yes?: string
  /** The way out. Defaults to "Cancel", or "Keep it" when the question is itself about cancelling. */
  no?: string
  /** Red confirm button, focus on the way out. Defaults from the verb. */
  danger?: boolean
}

export type AskRequest = { title: string; body: string; yes: string } & (
  | { kind: 'confirm'; no: string; danger: boolean }
  | { kind: 'text'; no: string; initial: string }
  | { kind: 'notice' }
)

export type AskAnswer = boolean | string | null
type Host = (request: AskRequest) => Promise<AskAnswer>

let host: Host | null = null

/** The mounted dialog registers itself; the returned function takes it away again. */
export function registerAskHost(next: Host): () => void {
  host = next
  return () => {
    if (host === next) host = null
  }
}

/** True when the house dialog is on the page. A form guard needs to know before it stops a submit. */
export const hasAskHost = () => host !== null

const LABEL: Record<string, string> = {
  Archive: 'Archive', Cancel: 'Yes, cancel', Clear: 'Clear', Close: 'Close', Delete: 'Delete', Discard: 'Discard', End: 'End it',
  Leave: 'Leave', Make: 'Make it', Move: 'Move', Offer: 'Offer', Permanently: 'Delete forever', Really: 'Send now',
  Refund: 'Refund', Reject: 'Reject', Remove: 'Remove', Requeue: 'Requeue', Reset: 'Reset', Restore: 'Restore',
  Send: 'Send', Stop: 'Stop', Take: 'Take it back', Turn: 'Turn on', Unfriend: 'Unfriend',
}
const DANGER = new Set(['Cancel', 'Clear', 'Delete', 'Discard', 'End', 'Leave', 'Permanently', 'Refund', 'Reject', 'Remove', 'Reset', 'Stop', 'Unfriend'])

/** The question, then what it means. "Delete this? It is gone." reads as a heading and a line under it. */
export function splitQuestion(message: string): { title: string; body: string } {
  const text = message.trim()
  const cut = /\?\s+(?=\S)/.exec(text)
  if (!cut) {
    // The question may come last: "Nobody else can see your changes. Close anyway?"
    const last = /[.!]\s+([^.!?]+\?)$/.exec(text)
    return last ? { title: last[1]!, body: text.slice(0, last.index + 1) } : { title: text, body: '' }
  }
  return { title: text.slice(0, cut.index + 1), body: text.slice(cut.index + cut[0].length) }
}

export function confirmRequest(message: string, options: AskOptions = {}): AskRequest {
  const parts = splitQuestion(message)
  const verb = parts.title.split(/\s/, 1)[0] ?? ''
  return {
    kind: 'confirm',
    ...parts,
    yes: options.yes ?? LABEL[verb] ?? 'Continue',
    no: options.no ?? (verb === 'Cancel' ? 'Keep it' : 'Cancel'),
    danger: options.danger ?? DANGER.has(verb),
  }
}

/** Ask yes or no. */
export async function askConfirm(message: string, options?: AskOptions): Promise<boolean> {
  if (!host) return window.confirm(message)
  return (await host(confirmRequest(message, options))) === true
}

/** Ask for one line of text. Null means the person backed out; an empty string is an answer. */
export async function askText(message: string, initial = '', options: Pick<AskOptions, 'yes'> = {}): Promise<string | null> {
  if (!host) return window.prompt(message, initial)
  const answer = await host({ kind: 'text', title: message, body: '', yes: options.yes ?? 'Save', no: 'Cancel', initial })
  return typeof answer === 'string' ? answer : null
}

/** Say something went wrong, and wait until it has been read. */
export async function tell(message: string): Promise<void> {
  if (!host) return window.alert(message)
  await host({ kind: 'notice', title: 'That did not go through', body: message, yes: 'Got it' })
}
