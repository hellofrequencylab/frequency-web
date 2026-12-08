// THE CHECKS A DEAL EMAIL PASSES BEFORE ANYONE SEES IT (LIVE-2980, owner 2026-12-02 after a seven-paragraph
// pitch went to a coffee shop: "how we can not let that happen again").
//
// Vera's draft is held, never shown, unless it reads like the founder writing to a neighbor: short, one true
// line about them that we can point to in what we know, one question, no links but the ones the note is
// allowed, no tracking, no pitch words. A failed check goes back to Vera once with the reasons; a second fail
// holds the draft and says why. PURE: no IO, so it is unit-tested, and the gold examples live in its test.

const FIRST_TOUCH_MAX_WORDS = 90

/** Pitch words a neighbor never writes, from the spec's never-list. Matched case-blind on the subject and body. */
const BANNED: readonly [RegExp, string][] = [
  [/case stud/i, 'a case study'],
  [/founding businesses/i, 'the founding businesses offer'],
  [/stitch/i, 'stitching tools together'],
  [/\btools?\b/i, 'tools talk'],
  [/\bplatform\b/i, '"platform"'],
  [/all[- ]in[- ]one/i, '"all-in-one"'],
  [/community collective/i, '"community collective"'],
  [/poke around/i, '"poke around"'],
  [/shout(?:ing)? into/i, 'shouting into the feed'],
  [/hope (?:this|you're|you are)/i, '"I hope this finds you"'],
  [/\bi saw your\b/i, '"I saw your" (we came across it; we did not see it)'],
  [/game[- ]?changer|revolution|unlock|supercharge|seamless|leverage/i, 'marketing words'],
  [/\b(?:love|admire) what you (?:do\b|(?:'re|are) doing\b)|\b(?:love|admire) what you're doing\b/i, 'a generic compliment ("love what you\'re up to" only right after the detail)'],
  // The spec's never-list (lib/crm/outreach-voice.ts section 5): a first note is not a pitch for a call or a feature.
  [/creator beta/i, '"Creator Beta" (it is "the beta")'],
  [/\bbookings?\b|\brsvps?\b|in one place|dashboard|\bmemberships?\b/i, 'feature talk'],
  [/reach(?:ing)? out|touch base|circle back|synergy|partnership|opportunity|excited to announce|thrilled/i, 'sales phrases'],
  [/\bmidnight\b|full room|packed house|sold out/i, 'words the brand never uses'],
  // LIVE-3252 (owner 2026-12-08): never tell someone we put their event up as a favor. Say we listed it and ask.
  [/\bi(?:'ve)? (?:put|posted|added) (?:your|it|them|their)\b[^.\n]{0,80}\b(?:on (?:it|here|there|frequency)|to (?:it|frequency)|up)\b|\bi(?:'ve)? put (?:it|them) up\b/i, 'telling them we put their event up as a favor (say we listed it and ask if that is okay)'],
  // Owner 2026-12-02: "listing is ALWAYS free ... don't mention any money stuff". A first note is "hey neighbor,
  // come check out the beta": no prices, no trials, no free-until dates.
  [/\$\s?\d|(?<!feel )\bfree\b|\bprices?\b|pricing|\bcosts?\b|\btrial\b|discount|\bpa(?:y|id|ying)\b|\bfees?\b|\bno card\b|\b(?:through|until|till) (?:jan|january|feb|february|the end of)/i, 'money talk'],
]

/** A first note never asks for a call or a demo; a follow-up may offer a short look. */
const CALL_ASK = /walk-?through|\bdemo\b|\b10[- ]minutes?\b|quick call|book a time|pick a time|onboard/i

const URL_RE = /\bhttps?:\/\/[^\s<>()]+|\bwww\.[^\s<>()]+|\b[a-z0-9-]+\.(?:com|org|net|co|io|app|ly)\/[^\s<>()]*/gi

export interface FirstTouchContext {
  /** True for email 1: the 90-word cap, the one-question rule and the grounded personal line apply. */
  firstTouch: boolean
  /** Links the note may carry, exactly (the listed event's claim link; the follow-up's booking link). */
  allowedLinks: readonly string[]
  /** What we actually know about them: the deal's notes, and their own page when we read it. */
  knownText: string
  /** The exact words Vera says her personal line came from. */
  detailSource: string | null
  /** True when the lead is a place, not a person who hosts: the word "creator" is wrong for them. */
  venue?: boolean
  /** How the note must end ("Daniel Tyack\nFounder" on Frequency's own deals). Unset: any sign-off. */
  signOff?: string | null
}

const norm = (s: string) => s.toLowerCase().replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim()

/** The body without its sign-off (the last short paragraph), for the word count. */
function withoutSignOff(body: string): string {
  const paras = body.trim().split(/\n\s*\n/)
  const last = paras[paras.length - 1] ?? ''
  return paras.length > 1 && last.split(/\s+/).length <= 8 ? paras.slice(0, -1).join('\n\n') : body
}

// Lines the deal notes always carry, which say nothing true about the person.
const BOILERPLATE = /^(found by flowweb|organization:|found at:|email:|phone:|web:|goal:|source:|socials?:|instagram:|address:|===|on frequency:|elsewhere|- none|unclaimed events on frequency|claim link)/i

/** True when the notes hold at least one line that says something about the person beyond who and where. */
export function notesHaveSomethingTrue(notes: string | null | undefined): boolean {
  return (notes ?? '')
    .split('\n')
    .map((l) => l.trim())
    .some((l) => l.length >= 20 && !BOILERPLATE.test(l) && !/^https?:\/\/\S+$/.test(l))
}

// A picture emoji, not a digit or a sign that also counts as Emoji. A skin tone is part of the emoji before it.
const EMOJI_SRC = '\\p{Extended_Pictographic}(?:\\uFE0F)?(?:[\\u{1F3FB}-\\u{1F3FF}])?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F)?)*'
const EMOJI = new RegExp(EMOJI_SRC, 'u')
const EMOJI_G = new RegExp(EMOJI_SRC, 'gu')

/** Every skin tone made the medium one (owner 2026-12-02: "Make all skin tone emojis mid tan"): another tone becomes
 *  medium, and a hand or person with no tone gets it. Run on every draft before anyone reads it. */
export function midTan(text: string): string {
  return text
    .replace(/[\u{1F3FB}-\u{1F3FF}]/gu, '\u{1F3FD}')
    .replace(/(\p{Emoji_Modifier_Base})(?![\u{1F3FB}-\u{1F3FF}])/gu, '$1\u{1F3FD}')
}

// A system notice, not a neighbor (owner 2026-12-02 on the Yoga Fits Me draft: "the worst intro"): how we found
// them, what we did to their event, what state their page is in. Matched with the links taken out.
const NOTICE: readonly RegExp[] = [
  /\bunclaimed\b/i,
  /\blistings?\b/i,
  /\bclaim(?:s|ed|ing)?\b/i,
  /(?:our|a) (?:local )?search|showed up in|scraped|we found (?:you|them|it)|we added (?:them|it|your)/i,
  /\b(?:nobody|no one)(?:'s|’s| is) (?:managing|running|looking after)/i,
]

// The first paragraph acknowledges them before anything else (owner 2026-12-02: "an INTRO email that's supposed to
// acknowledge her existence before bossing her around"): no ask, no link, no us.
const OPENING_ASK = /\bclaim|sign up|set up|\bjoin\b|check (?:it |us )?out|\bclick|\bgrab\b|\bbook\b|\blist (?:it|your|what)|get your|take a look|come (?:by|see|check|look|try)|\badd your|\bfix\b|\bupdate\b/i
const OPENING_US = /\bfrequency\b|\bwe\b|\bwe're\b|\bour\b|\bi'm building|\bbeta\b/i

/** The note's first paragraph: the greeting and what we came across about them. A greeting on a line of its own
 *  ("Hi Jennifer,") belongs with the paragraph after it. */
function opening(body: string): string {
  const paras = body.trim().split(/\n\s*\n/)
  const first = paras[0] ?? ''
  return first.split(/\s+/).length <= 4 && paras[1] ? `${first}\n\n${paras[1]}` : first
}

/** Every reason this draft cannot be shown. Empty means it passes. */
export function checkDealEmail(draft: { subject: string; body: string }, ctx: FirstTouchContext): string[] {
  const out: string[] = []
  const all = `${draft.subject}\n${draft.body}`
  const words = withoutSignOff(draft.body).split(/\s+/).filter(Boolean).length
  if (ctx.firstTouch && words > FIRST_TOUCH_MAX_WORDS) out.push(`It runs ${words} words; a first note stays under ${FIRST_TOUCH_MAX_WORDS}.`)
  if (/^\s*(re|fwd?):/i.test(draft.subject)) out.push('The subject pretends to be a reply.')
  if (/utm_/i.test(all)) out.push('A link carries tracking.')
  if (/&(?:amp|lt|gt|quot|#\d+);/i.test(all)) out.push('The text has HTML entities in it.')
  const allowed = new Set(ctx.allowedLinks.map((l) => l.replace(/[.,)]+$/, '')))
  for (const m of all.match(URL_RE) ?? []) {
    if (!allowed.has(m.replace(/[.,)]+$/, ''))) out.push(`It carries a link it should not: ${m.slice(0, 80)}`)
  }
  if (/[[\]{}]/.test(all)) out.push('A bracket or merge field is left in.')
  // Daniel uses one now and then on a warm line, never on the ask (outreach-voice.ts section 6).
  if ((draft.body.match(/!/g) ?? []).length > 1 || /!/.test(draft.subject)) out.push('It has more than one exclamation point.')
  if (/\?!|!\?/.test(all)) out.push('It shouts the question.')
  // Owner 2026-12-02: "an appropriate emoji or two ... all skin tone emojis mid tan". Never in the subject.
  if (EMOJI.test(draft.subject)) out.push('The subject has an emoji.')
  if ((draft.body.match(EMOJI_G) ?? []).length > 2) out.push('It has more than two emoji.')
  if (/[\u{1F3FB}\u{1F3FC}\u{1F3FE}\u{1F3FF}]/u.test(all)) out.push('An emoji skin tone is not the medium tone.')
  if (/[—–]/.test(all)) out.push('It has an em dash.')
  for (const [re, what] of BANNED) if (re.test(all)) out.push(`It reads like a pitch: ${what}.`)
  const words_ = all.replace(URL_RE, ' ')
  if (/unclaimed|listing|claim|frequency|\(/i.test(draft.subject)) out.push('The subject reads like a system notice, not a note to a neighbor.')
  if (NOTICE.some((re) => re.test(words_))) out.push('It reads like a system notice (how we found them, their listing, claiming it), not a neighbor saying hello.')
  if (ctx.signOff && !draft.body.trim().endsWith(ctx.signOff.trim())) out.push(`It is not signed "${ctx.signOff.trim().replace(/\n/g, ' / ')}".`)
  if (ctx.venue && /creator/i.test(all)) out.push('It calls a place a creator.')
  else if (ctx.firstTouch && /\bcreators?\b/i.test(all)) out.push('It calls them a creator.')
  if (ctx.firstTouch) {
    const open = opening(draft.body)
    if (!/^(?:hey|yo)\b/i.test(open)) out.push(`It opens "${open.split(/[\s,]/)[0]}", not "Hey".`)
    if (URL_RE.test(open)) out.push('Its first paragraph carries a link; the first lines are about them.')
    URL_RE.lastIndex = 0
    if (/\?/.test(open) || OPENING_ASK.test(open)) out.push('It asks them to do something before it says anything about them.')
    if (OPENING_US.test(open)) out.push('Its first paragraph is about us, not them.')
    if (CALL_ASK.test(all)) out.push('It reads like a pitch: asking for a call or a demo.')
    const asks = (withoutSignOff(draft.body).replace(URL_RE, '').match(/\?/g) ?? []).length
    if (asks !== 1) out.push(asks === 0 ? 'It never asks a question.' : 'It asks more than one question.')
    const detail = norm(ctx.detailSource ?? '')
    if (detail.length < 12) out.push('It has no true line about them.')
    else if (!norm(ctx.knownText).includes(detail)) out.push('Its line about them is not in anything we know about them.')
    else if (BOILERPLATE.test(detail) || /^https?:\/\//.test(detail)) out.push('Its line about them is only who or where, not something true about them.')
    else {
      const anchors = detail.split(/[^a-z0-9']+/).filter((w) => w.length >= 5)
      const body = norm(draft.body)
      if (!anchors.some((w) => body.includes(w))) out.push('Its line about them does not show up in the email.')
      else if (!anchors.some((w) => norm(open).includes(w))) out.push('Its line about them is not in the first paragraph; the note opens with them.')
    }
  }
  return out
}

/** Their own page to read for a true detail: the "Found at" link, else the first "Web" link, never a social or our own. */
export function leadPageUrl(notes: string | null | undefined): string | null {
  const lines = (notes ?? '').split('\n')
  const pick = (re: RegExp) => lines.map((l) => re.exec(l)?.[1]).find((u): u is string => !!u && !/frequencylocal\.com|instagram\.com|facebook\.com|linkedin\.com|wa\.me|airbnb\.com/i.test(u))
  return pick(/^\s*Found at:\s*(https?:\/\/\S+)/i) ?? pick(/^\s*Web:\s*(https?:\/\/[^\s,]+)/i) ?? null
}
