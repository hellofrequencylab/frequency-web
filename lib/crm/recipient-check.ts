// THE RECIPIENT CHECK (EMAIL-124, owner 2026-12-16: "Put another layer in of double checking the person's info we
// are sending a message to. Making sure we have a legit name, authentic personal message and something to draw
// them in and engage."). A second gate on a founder first note, after the email check and before an inbox is
// spent: a real first name (never "there"), a personal line that names something specific they run (not the
// stock "I came across X while looking at who hosts things nearby" or a bare "I love what you are up to"), and,
// when the note invites them to put something on Frequency, the thing it names. A failure HOLDS the step with
// these reasons (the automation console lists it with an edit box); nothing is dropped. PURE.

export interface RecipientFacts {
  /** The filled {{first_name}} ("there" when no person's name was found). */
  firstName: string
  /** The filled {{personal_line}}. */
  personalLine: string
  /** The filled {{event_name}}. */
  eventName: string
  /** True when the step's body uses {{event_name}}, so the note's hook depends on it. */
  needsEvent: boolean
}

/** Words a specific line keeps once its stock opening and closing are taken off. */
const MIN_SPECIFIC_WORDS = 6

const STOCK = [
  /^\s*i (?:came across|found|ran into|stumbled on)\s+/i,
  /[,.]?\s*(?:and|so)?\s*i (?:love|like) what you(?:'re| are) (?:up to|doing)[.!]?\s*$/i,
  /\s*while (?:i was )?looking at who hosts things nearby[.!]?\s*$/i,
]

/** The specific part of a personal line: the line without its stock opening and closing. */
export function specificPart(line: string): string {
  let s = (line ?? '').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()
  for (const re of STOCK) s = s.replace(re, '')
  return s.replace(/[,.!\s]+$/, '').trim()
}

/** Why this first note should not go to this person yet ([] when it may go). */
export function checkFounderRecipient(f: RecipientFacts): string[] {
  const reasons: string[] = []
  const first = (f.firstName ?? '').trim()
  if (!first || first.toLowerCase() === 'there')
    reasons.push('no real first name: add the name of the person who runs it, or leave them out')
  const line = (f.personalLine ?? '').trim()
  if (!line) reasons.push('no personal line: write one true sentence about something specific they run')
  else if (specificPart(line).split(' ').filter(Boolean).length < MIN_SPECIFIC_WORDS)
    reasons.push('the personal line is generic: name something specific they run and what you like about it')
  if (f.needsEvent && !(f.eventName ?? '').trim())
    reasons.push('nothing to invite them about: set the class, series or event the note asks to put on Frequency')
  return reasons
}
