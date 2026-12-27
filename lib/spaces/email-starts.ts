// EMAIL HOME (EMAIL-150, plan 3.1, screens D1 / P1). The pure half of the Space Email Home: which view a
// visit to /spaces/<slug>/settings/email opens, and the plain starting drafts behind "Or start from". No
// I/O, so the rules are tested on their own. The words are a starting point the owner rewrites: no names,
// no invented facts, no dashes.

export type EmailStartKind = 'event' | 'news' | 'welcome' | 'winback' | 'blank'

/** The "Or start from" chips, in screen order. */
export const EMAIL_STARTS: readonly { kind: EmailStartKind; label: string }[] = [
  { kind: 'event', label: 'Event invite' },
  { kind: 'news', label: 'News note' },
  { kind: 'welcome', label: 'Welcome' },
  { kind: 'winback', label: 'Win back' },
  { kind: 'blank', label: 'Blank' },
]

export function asEmailStart(raw: unknown): EmailStartKind | null {
  return EMAIL_STARTS.some((s) => s.kind === raw) ? (raw as EmailStartKind) : null
}

/** The first subject and body for a start, in the Space's name. Blank is empty. */
export function emailStartDraft(kind: EmailStartKind, spaceName: string): { subject: string; body: string } {
  const name = spaceName.trim() || 'us'
  switch (kind) {
    case 'event':
      return {
        subject: `Come join us at ${name}`,
        body: `We have something coming up and we would love to see you there.\n\nWhat:\nWhen:\nWhere:\n\nSave your spot here:`,
      }
    case 'news':
      return { subject: `News from ${name}`, body: `Here is what is new at ${name}.\n\n` }
    case 'welcome':
      return {
        subject: `Welcome to ${name}`,
        body: `Thank you for being here. Here is what to expect from us, and the best way to get started.\n\n`,
      }
    case 'winback':
      return {
        subject: 'It has been a while',
        body: `We have missed you at ${name}. Here is what is coming up, in case you would like to come back.\n\n`,
      }
    default:
      return { subject: '', body: '' }
  }
}

/** Which view a visit opens. With the switch on, a bare visit lands on Home; anything that names an email,
 *  a list, a start or the full list opens the writer as before. With it off, always the writer. */
export function emailHomeView(
  homeOn: boolean,
  params: { edit?: unknown; to?: unknown; new?: unknown; start?: unknown; view?: unknown },
): 'home' | 'emails' | 'results' | 'audiences' | 'settings' | 'write' {
  if (!homeOn) return 'write'
  if (params.view === 'emails') return 'emails'
  if (params.view === 'results') return 'results'
  if (params.view === 'audiences') return 'audiences'
  if (params.view === 'settings') return 'settings'
  const named = [params.edit, params.to, params.new, params.start, params.view].some((v) => typeof v === 'string' && v.length > 0)
  return named ? 'write' : 'home'
}
