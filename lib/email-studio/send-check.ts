// THE CHECK EVERY GENERATED OR PERSONALIZED EMAIL PASSES BEFORE IT CAN BE QUEUED OR SENT (LIVE-3052).
//
// Owner ask 2026-12-03 ("Create a check and edit system before any email gets written"), after the founder
// outreach nearly went out greeting people with the first word of a business ("Hey Oceanside", "Hey The",
// "Hey Dr."), the wrong person for an inbox ("Hey Matt" to kenna@) and the FlowWeb stamp as an opening line.
//
// It reads the email AS THE PERSON WILL GET IT (merge fields filled, footer on) and returns two lists:
//   - blocks: the email cannot be queued or sent until a person edits it. The callers hold it, never drop it:
//     the Deals enroll queue (components/spaces/automation/deal-enroll-queue.tsx) shows each rendered email
//     with its blocks and lets the person fix it inline; the drip runner holds a step that fails here and the
//     automation console lists it with an edit box; the Deal drawer refuses the send with the reasons.
//   - warnings: a person should look, nothing is held.
//
// Three layers. UNIVERSAL (every email from every Space): the greeting is a real first name, no merge field is
// left unrendered, no internal or debug text. LEGAL (anything commercial): a way out and the postal line.
// FREQUENCY'S OWN VOICE (the root Space's outreach, Frequency's campaigns): Daniel's rules from
// lib/crm/outreach-voice.ts and the owner rulings of 12-02 and 12-03 (sign-off, one "!", 1-2 emoji, short, no
// money talk in outreach, a listing is always free, a place is never a "creator", no "full room", never
// "Midnight", no hard claims, links through /q, prices that match the live catalog, and only a paid Founding
// Year is ever called locked). PURE and framework-free, so the client queue runs the same check live.

import { catalogItems } from '@/lib/billing/pricing-keys'
import { FOUNDING_YEAR } from '@/lib/billing/founding-year'
import { NETWORK_PLAN } from '@/lib/pricing/plans'
import { PWYW_CONFIG_DEFAULT } from '@/lib/pricing/catalog-config'
import { BOC_PRICE } from '@/lib/courses/boc-offer'
import { PLATFORM_POSTAL_LINE } from '@/lib/email-studio/postal'
import { isReservedTestAddress } from '@/lib/spaces/sandbox'

/** What the email is: a one-to-one outreach note, a campaign or drip to a list, or a lifecycle note. */
type EmailCheckKind = 'outreach' | 'campaign' | 'lifecycle'

export interface EmailCheckInput {
  subject: string
  /** The body as it goes out: plain text or HTML, merge fields filled. */
  body: string
  kind: EmailCheckKind
  /** The address it goes to, for the greeting-matches-the-inbox check. */
  to?: string | null
  /** The person's full name when we know it (a contact's display name), so "Hey Robert" to pastor@ passes. */
  fullName?: string | null
  /** The business or Deal title the note is about, so "Hey Pair" (Pair A Dice Games) is caught. */
  orgName?: string | null
  /** Frequency itself is speaking (the root Space, a platform send): its voice, price and lock rules apply. */
  frequencyVoice?: boolean
  /** The lead is a place (a cafe, a brewery): "creator" is wrong for them. */
  venue?: boolean
  /** The legal footer is added after this check (the campaign shell); the footer check is skipped. */
  footerAddedLater?: boolean
  /** A one-to-one email a person wrote or approved and is sending themselves (the Deal drawer): no list footer, and
   *  length, links and money talk (a Deal past its first note may talk price) are for them to judge (warnings), while
   *  names, merge fields, internal text, voice, prices and the lock rule still block. */
  oneToOne?: boolean
}

interface EmailCheckIssue {
  rule: string
  detail: string
}

export interface EmailCheckResult {
  blocks: EmailCheckIssue[]
  warnings: EmailCheckIssue[]
}

// ── Names ────────────────────────────────────────────────────────────────────────────────────────────

// Words that start a business, a title or a place, never a person's first name. Matched on the greeting's first word.
const NOT_A_NAME = new Set(
  (
    'the a an and of our my your this that dr dr. mr mrs ms miss mx prof rev pastor sir madam team staff crew friends folks ' +
    'admin info hello contact support office owner manager management studio studios gallery museum center centre cafe ' +
    'coffee brewing brewery brewhouse winery wine yoga pilates fitness gym art arts music sound games game comics books ' +
    'shop store market collective club association society foundation church temple fellowship school academy institute ' +
    'company co inc llc events event community house home kitchen bar pub grill tavern taproom farm ranch theater theatre ' +
    'hall park hotel spa salon dance soul sacred spirit spiritual healing wellness meditation circle north south east west ' +
    'county city village oceanside carlsbad encinitas vista escondido leucadia cardiff solana del mar san diego poway ' +
    'fallbrook temecula ramona julian valley beach coast coastal pacific mesa rim blue red green black white golden grand ' +
    'new old local seaside sunset sunrise peace love good happy creative open free unknown null undefined none n/a na test ' +
    'customer guest member subscriber user lead neighbor neighbour'
  ).split(/\s+/),
)

// Greetings that name nobody and are always fine.
const NOBODY = new Set(['there', 'friend', 'friends', 'neighbor', 'neighbors', 'neighbour', 'all', 'everyone', 'everybody', 'folks', 'team', 'y\'all', 'yall'])

// Inboxes that belong to a role, not a person: any name may open a note to them.
const ROLE_INBOX =
  /^(info|hello|hi|hey|contact|events?|admin|office|team|bookings?|book|studio|support|sales|marketing|general|mail|inquir(?:y|ies)|enquir(?:y|ies)|frontdesk|front|desk|manager|owner|shop|store|orders?|community|members?|membership|programs?|yoga|music|art|gallery|reservations?|rsvp|tickets?|press|media|social|connect|care|love|welcome|staff|crew|beer|wine|coffee|eat|food|catering|classes|class|learn|education|director|ops|hr|jobs|careers|billing|accounts?|finance|noreply|no-reply)$/i

// Common given names, to tell a person's inbox (kenna@) from a business one (duckfoot@). Lowercase, short forms kept.
const GIVEN_NAMES = new Set(
  (
    'aaron abby adam adrian aiden alex alexa alexis ali alice alicia alison allison amanda amber amy ana andrea andi andrew ' +
    'andy angela angie anna anne annie anthony april ashley ashlyn austin ava bailey barbara becca becky ben benjamin beth ' +
    'betty bill billy blake bob bobby brad brandon brenda brent brian brittany brooke bryan caitlin cameron candy cara carl ' +
    'carla carlos carol caroline carrie casey cassie catherine cathy chad charles charlie charlotte chelsea cheryl chloe chris ' +
    'christina christine christopher cindy claire colin connor cora courtney craig crystal cynthia dan dana daniel danielle ' +
    'dave david dawn dean deb debbie deborah denise dennis derek diana diane dominic don donna doug dylan ed eddie edward ' +
    'elena eli elijah elizabeth ellen ellie emily emma eric erica erika erin ethan eva evan faith frank gabe gabriel gail ' +
    'gary george grace greg gregory hailey hannah harry hasti heather heidi helen holly ian isaac isabella jack jackie jacob ' +
    'jada jake james jamie jane janet jared jasmine jason jay jean jeff jen jenn jenna jennifer jenny jeremy jesse jessica ' +
    'jill jim jimmy jo joan joe joel john johnny jon jonathan jordan jose joseph josh joshua joy juan judy julia julie justin ' +
    'kaitlyn kara karen kate katherine kathleen kathy katie kayla keith kelly kelsey ken kenna kenneth kevin kim kimberly ' +
    'kris kristen kristin kyle lance laura lauren leah lee leo liam linda lindsay lindsey lisa liz lizzie logan lori lucas ' +
    'lucy luis luke lynn mackenzie madison malin mandy marc marcus margaret maria marie marisa mark martha martin mary ' +
    'mathias matt matthew maya megan meg melanie melissa merry mia michael michelle mike molly monica morgan nancy natalie ' +
    'nate nathan neil nicholas nick nicole noah olivia owen paige pam pamela pat patrick paul paula peter phil phillip rachel ' +
    'randy ray rebecca rich richard rick rob robert robin rod roger ron rose ruth ryan sam samantha sandra sandy sara sarah ' +
    'scott sean seth shannon sharon shawn shelby sherri shiva sophia stacy stephanie stephen steve steven sue susan tammy tara ' +
    'taylor ted teresa terry tim timothy tina todd tom tommy tony tori tracy travis trevor troy tyler valerie vanessa vicky ' +
    'victoria vince wendy will william zach zachary zoe'
  ).split(/\s+/),
)

const NAME_WORD = /^[A-ZÀ-Þ][A-Za-zÀ-ÿ'’-]*[a-zà-ÿ][A-Za-zÀ-ÿ'’-]*$/

/** True when `raw` reads as a person's first name: a capitalised word of letters, not all caps, not a business,
 *  title, article or place word, not a handle or an address. */
function looksLikeFirstName(raw: string | null | undefined): boolean {
  const w = (raw ?? '').trim()
  if (w.length < 2 || w.length > 24) return false
  if (!NAME_WORD.test(w)) return false
  if (w.length > 1 && w === w.toUpperCase()) return false
  return !NOT_A_NAME.has(w.toLowerCase())
}

/** A usable first name from a display name, or null: the first word, only when it reads as a person's name. */
export function usableFirstName(displayName: string | null | undefined): string | null {
  const s = (displayName ?? '').replace(/\s+/g, ' ').trim()
  if (!s || s.includes('@')) return null
  const raw = s.split(' ')[0].replace(/[,.;:]+$/, '')
  // A name typed all in lowercase ("kenna") is still a name: capitalise it. All caps stays refused (a brand or a shout).
  const first = /^[a-zà-ÿ][a-zà-ÿ'’-]+$/.test(raw) ? raw[0].toUpperCase() + raw.slice(1) : raw
  return looksLikeFirstName(first) ? first : null
}

// Words that make a title a business, a group or a place rather than a person.
const BUSINESS_WORD =
  /\b(?:studios?|gallery|museum|cent(?:er|re)|cafe|café|coffee|brewing|brewery|winery|wines?|cellars?|yoga|pilates|fitness|gym|arts?|music|sound|games?|gaming|comics|books?|shop|store|market|collective|club|association|society|foundation|church|temple|fellowship|school|academy|institute|company|co\.?|inc\.?|llc|events?|team|community|house|kitchen|bar|pub|taproom|farms?|ranch|theat(?:er|re)|hall|park|hotel|spa|salon|dance|wellness|meditation|healing|circle|cyclery|conservancy|partnership|committee|mead|cider|swap|band|productions?|coaching|acupuncture|valley|tasting|room|north|south|county|city|village)\b/i

const PARTICLE = /^(?:de|da|del|della|di|du|la|le|van|von|der|den|bin|al|y)$/i

/** True when a title reads as people's names ("Cora Tran", "Ellen Wier and Neil Mallinson", "Shiva J"). */
function personTitle(org: string): boolean {
  if (BUSINESS_WORD.test(org)) return false
  const chunks = org.split(/\s+(?:and|&|\+)\s+|,\s*/i).map((c) => c.trim()).filter(Boolean)
  return chunks.length > 0 && chunks.every((c) => {
    const parts = c.split(/\s+/)
    return parts.length <= 4 && looksLikeFirstName(parts[0].replace(/[.,]+$/, '')) &&
      parts.slice(1).every((p) => PARTICLE.test(p) || /^[A-Z][A-Za-zÀ-ÿ'’.-]*$/.test(p))
  })
}

/** True when a business or Deal title starts with this word and is not itself people's names ("Pair A Dice
 *  Games" starts with "Pair"; "Cora Tran" is a person). A bracketed part ("(Rob North)") is left out. */
function startsBusinessName(word: string, orgName: string | null | undefined): boolean {
  const org = (orgName ?? '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
  const first = org.split(' ')[0] ?? ''
  if (!first || first.toLowerCase() !== word.toLowerCase()) return false
  return !personTitle(org)
}

const FREEMAIL = /^(?:gmail|googlemail|yahoo|ymail|hotmail|outlook|live|msn|icloud|me|mac|aol|proton|protonmail|comcast|cox|sbcglobal|att)\./i

/** True when the greeting word is the brand in the address ("Hey Breathe" to admin@breathedegrees.com, "Hey Covet" to
 *  covetartgallery@gmail.com), not the person: it sits inside the domain or a business-style inbox, the inbox does
 *  not start with it, and the person's own name does not start with it. */
function brandInAddress(word: string, to: string, fullName: string | null | undefined): boolean {
  const w = word.toLowerCase()
  if (w.length < 3) return false
  if ((fullName ?? '').trim().toLowerCase().split(/\s+/)[0] === w) return false
  const [local = '', domain = ''] = to.trim().toLowerCase().split('@')
  if (local.startsWith(w) && (local === w || GIVEN_NAMES.has(w))) return false
  if (!FREEMAIL.test(domain) && domain.split('.')[0].includes(w) && !local.startsWith(w)) return true
  return local.includes(w) && local.length >= w.length + 4 && !local.split(/[._+-]/).includes(w)
}

const GREETING = /^\s*(hey|hi|hello|dear|yo|good (?:morning|afternoon|evening))\b[ \t]*([^,\n!.:;?]*)/i

/** The name a greeting uses ("Hey Kenna," -> "Kenna"), '' for a bare greeting, null when there is no greeting. */
function greetingName(text: string): string | null {
  const m = GREETING.exec(text)
  if (!m) return null
  return m[2].trim()
}

const sameName = (a: string, b: string) => {
  const x = a.toLowerCase()
  const y = b.toLowerCase()
  return x === y || (x.length >= 3 && y.length >= 3 && (x.startsWith(y.slice(0, 3)) || y.startsWith(x.slice(0, 3))))
}

/** The given name an inbox belongs to (kenna@, kenna.smith@, kenna_s@), or null for a role or business inbox. */
function inboxGivenName(to: string): string | null {
  const local = to.trim().toLowerCase().split('@')[0] ?? ''
  if (!local || ROLE_INBOX.test(local)) return null
  const first = local.split(/[._+-]/)[0].replace(/\d+$/, '')
  return GIVEN_NAMES.has(first) ? first : null
}

// ── Rendering ────────────────────────────────────────────────────────────────────────────────────────

const URL_G = /\bhttps?:\/\/[^\s<>()"']+|\bwww\.[^\s<>()"']+/gi

/** The text a person reads: HTML tags, styles and comments out, entities decoded, links kept for the link checks. */
// Tokens the send seam swaps for each reader's own value AFTER this check (lib/spaces/email.ts
// SPACE_UNSUBSCRIBE_PLACEHOLDER: every Space email compiles its unsubscribe link as this). They are ours, never
// an unfilled merge tag, so the check reads past them (EMAIL-231).
const SEAM_TOKENS: readonly string[] = ['%%SPACE_UNSUBSCRIBE_URL%%']

function readable(body: string): string {
  let s = body ?? ''
  for (const t of SEAM_TOKENS) s = s.split(t).join('')
  if (!/<[a-z!/][\s\S]*>/i.test(s)) return s
  return s
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<a\b[^>]*href="([^"]+)"[^>]*>/gi, ' $1 ')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[<>]/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/[ \t]+/g, ' ')
}

/** The body before its way out and postal line (the P.S., the "--" footer, the unsubscribe line). */
function mainText(text: string): string {
  const cut = text.search(/\n\s*(?:P\.?S\.?\b|--\s*\n|unsubscribe\b|you(?:'re| are) receiving this)/i)
  return (cut > 0 ? text.slice(0, cut) : text).trim()
}

/** The main text without its sign-off (the last paragraph when it is a few short lines). */
function withoutSignOff(text: string): string {
  const paras = text.trim().split(/\n\s*\n/)
  const last = paras[paras.length - 1] ?? ''
  return paras.length > 1 && last.split(/\s+/).length <= 10 ? paras.slice(0, -1).join('\n\n') : text
}

// ── The universal checks ─────────────────────────────────────────────────────────────────────────────

// A merge field or placeholder that never got filled, in any of the syntaxes our tools and the AI use.
const UNRENDERED: readonly [RegExp, string][] = [
  [/\{\{[^}]*\}\}|\{%[^%]*%\}/, 'a {{merge field}}'],
  [/\*\|[A-Z_]+\|\*|%%[A-Za-z_]+%%|%[A-Z_]{3,}%/, 'a mailing-list merge tag'],
  [/\{\s*(?:first_?name|name|last_?name|email|company|business|event(?:_name)?|link|city)\s*\}/i, 'a {placeholder}'],
  [/\[(?:first ?name|name|their name|your name|business(?: name)?|company|event(?: name)?|insert[^\]]*|add [^\]]*|link|date|city|x+)\]/i, 'a [placeholder]'],
  [/<(?:first_?name|name|business|event)>/i, 'a <placeholder>'],
  [/\b(?:undefined|NaN)\b|\[object Object\]|(?:^|[\s,])null(?:[\s,.]|$)/, 'a value that never filled (undefined, null, NaN)'],
]

// Words from our own tools and notes that a reader must never see. Matched with the links taken out.
const INTERNAL: readonly [RegExp, string][] = [
  [/\bflow\s?web\b/i, 'the source tool\'s name (FlowWeb)'],
  [/\bhunt\s*:/i, 'a hunt label ("hunt:")'],
  [/\bfound (?:by|via|with) [A-Z][\w-]+/, 'how we found them ("Found by ...")'],
  [/^\s*(?:organization|found at|source|goal|hunt|claim link|deal|stage|status|notes?)\s*:/im, 'a line from the Deal\'s notes ("Organization:", "Source:")'],
  [/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i, 'an id'],
  [/\b(?:LIVE|SCAN|EMAIL|HYG|PERF|BOOK|SEC|OWN|FH)-\d{2,5}\b/, 'a ledger row id'],
  [/\b(?:deal_id|claim_token|enrolled_from|personal_line|first_name|event_name|claim_link|call_link|contact_id|space_id)\b/, 'a raw field name'],
  [/\blorem ipsum\b|\bTODO\b|\bFIXME\b|\bTBD\b|\bXXX\b/, 'a draft marker (TODO, TBD, lorem ipsum)'],
  [/\blocalhost\b|127\.0\.0\.1|\.vercel\.app\b|\.supabase\.co\b/i, 'a development address'],
  [/\b(?:as an ai|i'm an ai|language model|here(?:'s| is) (?:a|the|your) (?:draft|email|rewrite))\b/i, 'the AI talking about itself'],
]

// ── Frequency's voice ────────────────────────────────────────────────────────────────────────────────

const MONEY =
  /\$\s?\d|(?<!feel )\bfree\b|\bprices?\b|\bpricing\b|\bcosts?\b|\btrials?\b|\bdiscount|\bpa(?:y|id|ying)\b|\bfees?\b|\bno card\b|\bfounding\b|\bdeal of\b|\bsave \d|\b\d+% off\b|\bdeadline\b|\b(?:through|until|till|by) (?:jan|january|feb|february|dec|december|the end of)\b/i

const NEVER_WORDS: readonly [RegExp, string][] = [
  [/\bmidnight\b/i, '"Midnight" (a retired name)'],
  [/\bfull room\b|\bfill(?:s|ed|ing)? (?:a|the) room\b|\bpacked (?:house|room)\b|\bfull nights?\b|\bsold[- ]out\b/i, '"full room" imagery'],
]

const HARD_CLAIM =
  /\bguarantee(?:s|d)?\b|\b#\s?1\b|\bnumber one\b|\bbest in\b|\bproven\b|\b100\s?%|\b(?:double|triple|10x) your\b|\bno\.? ?1\b|\bthe best (?:way|place|app|platform)\b/i

const EMOJI_SRC = '\\p{Extended_Pictographic}(?:\\uFE0F)?(?:[\\u{1F3FB}-\\u{1F3FF}])?(?:\\u200D\\p{Extended_Pictographic}(?:\\uFE0F)?)*'
const EMOJI = new RegExp(EMOJI_SRC, 'u')
const EMOJI_G = new RegExp(EMOJI_SRC, 'gu')

const OUTREACH_MAX_WORDS = 140

// Every price Frequency charges today, in cents: the catalog's list and founding amounts per month and year, the
// Founding Year (lib/billing/founding-year.ts), the
// Network plan's parts, the Crew floor and suggestion, and the Business of Community course. A dollar amount in a
// Frequency email that is not one of these is a price we do not charge.
function livePriceCents(): Set<number> {
  const out = new Set<number>([0])
  for (const item of catalogItems()) {
    for (const a of [item.month, item.year]) {
      out.add(a.listCents)
      out.add(a.foundingCents)
    }
    // The struck "lists at" anchor for a year: twelve months at list (Collective "lists at $1,788").
    out.add(item.month.listCents * 12)
  }
  for (const group of [FOUNDING_YEAR.priceCents, FOUNDING_YEAR.renewalCents, FOUNDING_YEAR.monthlyRateCents]) {
    for (const v of Object.values(group)) out.add(v)
  }
  for (const v of Object.values(NETWORK_PLAN)) if (typeof v === 'number') out.add(v)
  out.add(PWYW_CONFIG_DEFAULT.minCents)
  out.add(PWYW_CONFIG_DEFAULT.suggestedCents)
  const boc = Number(BOC_PRICE.replace(/[^0-9.]/g, ''))
  if (Number.isFinite(boc)) out.add(Math.round(boc * 100))
  return out
}

let PRICES: Set<number> | null = null

/** Every dollar amount in the text, in cents. */
function dollarAmounts(text: string): number[] {
  return [...text.matchAll(/\$\s?(\d{1,3}(?:,\d{3})*|\d+)(?:\.(\d{2}))?/g)].map((m) => Number(m[1].replace(/,/g, '')) * 100 + Number(m[2] ?? 0))
}

const LOCK = /\block(?:s|ed|ing)?(?: in)?\b|\bgrandfather(?:ed)?\b|\bforever (?:price|rate)\b|\bkeep (?:this|that|the|your) (?:rate|price) (?:forever|for life)\b|\bfor life\b/i

/** LIVE-3252: "I put your X on it", "I added it to Frequency", "I put it up there": what we did, told as a gift. */
const AFTER_THE_FACT =
  /\bi(?:'ve)? (?:put|posted|added) (?:your|it|them|their)\b[^.\n]{0,80}\b(?:on (?:it|here|there|frequency)|to (?:it|frequency)|up)\b|\bi(?:'ve)? put (?:it|them) up\b/i

const sentences = (text: string) => text.split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim()).filter(Boolean)

// ── The check ────────────────────────────────────────────────────────────────────────────────────────

/** Every reason this email cannot go yet (blocks) and what a person should look at (warnings). PURE. */
export function checkOutgoingEmail(input: EmailCheckInput): EmailCheckResult {
  const blocks: EmailCheckIssue[] = []
  const warnings: EmailCheckIssue[] = []
  const block = (rule: string, detail: string) => {
    if (!blocks.some((b) => b.rule === rule && b.detail === detail)) blocks.push({ rule, detail })
  }
  const warn = (rule: string, detail: string) => {
    if (!warnings.some((b) => b.rule === rule && b.detail === detail)) warnings.push({ rule, detail })
  }

  const subject = (input.subject ?? '').trim()
  const text = readable(input.body ?? '').trim()
  const all = `${subject}\n${text}`
  const words = all.replace(URL_G, ' ')
  const main = mainText(text)
  const mainWords = main.replace(URL_G, ' ')
  const own = !!input.frequencyVoice
  const outreach = input.kind === 'outreach'

  // 0. LIVE-3782: a reserved test domain (the sandbox fakes on example.test) is never a real inbox.
  if (input.to && isReservedTestAddress(input.to)) block('test_address', `${input.to.trim()} is a test address, not a real inbox. Nothing is sent to it.`)

  if (!subject) block('empty', 'It has no subject.')
  if (!text) block('empty', 'It has no body.')

  // 1. The greeting names a real person, and the person this inbox belongs to.
  const greeted = greetingName(main)
  if (greeted) {
    const first = greeted.split(/\s+/)[0].replace(/[,.;:]+$/, '')
    if (!NOBODY.has(first.toLowerCase())) {
      if (!looksLikeFirstName(first) || startsBusinessName(first, input.orgName) || (input.to && brandInAddress(first, input.to, input.fullName))) {
        block('name', `It greets "${greeted}", which is not a person's first name. Use their name, or "there".`)
      } else if (input.to) {
        const inbox = inboxGivenName(input.to)
        const known = (input.fullName ?? '').toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 3)
        const local = input.to.toLowerCase().split('@')[0] ?? ''
        if (inbox && !sameName(inbox, first) && !known.some((w) => local.includes(w))) {
          block('name', `It greets "${first}" but goes to ${input.to}, which looks like ${inbox[0].toUpperCase()}${inbox.slice(1)}'s inbox.`)
        }
      }
    }
  }
  if (/^\s*(?:hey|hi|hello|dear)\s*,/i.test(main) && outreach) warn('name', 'It greets nobody by name ("Hey,"). "Hey there," reads warmer.')

  // 2. Nothing left unrendered.
  for (const [re, what] of UNRENDERED) if (re.test(all)) block('merge', `It still has ${what} in it.`)

  // 3. No internal or debug text.
  for (const [re, what] of INTERNAL) if (re.test(words)) block('internal', `It shows ${what}.`)

  // 4. The legal floor on anything commercial: a way out and the postal line.
  if (!input.footerAddedLater && !input.oneToOne && input.kind !== 'lifecycle') {
    if (!/unsubscribe|opt[- ]out|\/u\/|manage (?:your )?(?:email|preferences)/i.test(all)) block('legal', 'It has no unsubscribe link.')
    if (!all.includes(PLATFORM_POSTAL_LINE) && !/\b\d{2,6} [A-Za-z][\w .'-]{2,40},\s*[A-Za-z .'-]{2,30},?\s*[A-Z]{2}\s+\d{5}\b/.test(all)) {
      block('legal', 'It has no postal address in the footer.')
    }
  }

  // 4b. Consent (LIVE-3252, owner 2026-12-08, after an organizer wrote that we put her event up without
  // asking). Outreach never tells someone we already put their thing up as if it were a favor, and a note
  // that says we listed their thing also offers to take it down.
  if (outreach) {
    if (AFTER_THE_FACT.test(mainWords)) {
      block('consent', 'It says we put their event up as a favor. Say plainly that we listed it, ask if that is okay, and offer to take it down.')
    }
    if (/\blisted (?:your|it|them|their)\b/i.test(mainWords) && !/\btake (?:it|them) down\b/i.test(mainWords)) {
      block('consent', 'It says we listed their event but gives no way to take it down.')
    }
  }

  // 5. Frequency's own voice.
  if (own) {
    if (/[—–]/.test(all)) block('voice', 'It has an em dash.')
    for (const [re, what] of NEVER_WORDS) if (re.test(words)) block('voice', `It uses ${what}.`)
    if (HARD_CLAIM.test(words)) block('claim', 'It makes a hard claim (guaranteed, #1, proven, best). Say what is true instead.')
    if (input.venue && /\bcreators?\b/i.test(words)) block('voice', 'It calls a place a creator.')
    if (/\b(?:coffee ?shops?|caf[eé]s?|brewer(?:y|ies)|bars?|restaurants?|wineries|winery|shops?)\b[^.\n]{0,60}\bcreators?\b|\bcreators?\b[^.\n]{0,60}\b(?:coffee ?shops?|caf[eé]s?|brewer(?:y|ies)|wineries|winery)\b/i.test(words)) {
      block('voice', 'It calls a coffee shop or a place a creator.')
    }
    if (/\blisting\b[^.\n]{0,60}(?:\$\s?\d|\bpaid\b|\bprice|\bcosts?\b|\bfees?\b|\bupgrade\b|\bpay\b)|(?:\$\s?\d|\bpaid\b|\bfees?\b|\bpay to\b)[^.\n]{0,40}\blisting\b/i.test(words)) {
      block('money', 'It puts a price on a listing. A listing is always free.')
    }

    // Prices that match the live catalog, and only a paid Founding Year is ever called locked.
    PRICES ??= livePriceCents()
    for (const cents of dollarAmounts(words)) {
      if (!PRICES.has(cents)) block('price', `It quotes $${(cents / 100).toFixed(cents % 100 ? 2 : 0)}, which is not a price Frequency charges today.`)
    }
    for (const s of sentences(words)) {
      if (!LOCK.test(s) || !/\$|\bprice|\brate\b|\bplan\b|\bmonth|\byear/i.test(s)) continue
      if (!/founding year/i.test(s)) block('lock', `It calls a price locked without a paid Founding Year: "${s.slice(0, 90)}"`)
      else if (/\bmonthly\b|\/mo\b|a month\b|per month\b/i.test(s)) block('lock', `Only a paid Founding Year locks a price, never a monthly plan: "${s.slice(0, 90)}"`)
    }

    const bangs = (main.match(/!/g) ?? []).length
    const emoji = (main.match(EMOJI_G) ?? []).length
    if (outreach) {
      if (!/^\s*hey\b/i.test(main)) block('voice', `It opens "${main.split(/[\s,]/)[0] ?? ''}", not "Hey".`)
      if (!/Daniel Tyack\s*\n\s*Founder\b/.test(main)) block('voice', 'It is not signed "Daniel Tyack / Founder".')
      if (bangs > 1) block('voice', 'It has more than one exclamation point.')
      if (/!/.test(subject)) block('voice', 'The subject has an exclamation point.')
      if (emoji > 2) block('voice', 'It has more than two emoji.')
      if (EMOJI.test(subject)) block('voice', 'The subject has an emoji.')
      const count = withoutSignOff(mainWords).split(/\s+/).filter(Boolean).length
      if (count > OUTREACH_MAX_WORDS) (input.oneToOne ? warn : block)('length', `It runs ${count} words. Keep a personal note under ${OUTREACH_MAX_WORDS}.`)
      if (MONEY.test(mainWords) || MONEY.test(subject)) (input.oneToOne ? warn : block)('money', 'It talks about money (a price, free, a trial, a fee, a deadline). Outreach never does.')
      for (const m of main.match(URL_G) ?? []) {
        const u = m.replace(/[.,)]+$/, '')
        if (!/^https?:\/\/(?:(?:[a-z0-9-]+\.)*frequencylocal\.com\/q\/|frequ\.co\/)[A-Za-z0-9_-]+\/?$/i.test(u)) {
          ;(input.oneToOne ? warn : block)('link', `A link does not go through a Frequency /q short link: ${u.slice(0, 80)}`)
        }
      }
      if (/utm_/i.test(main)) block('link', 'A link carries tracking tags in plain sight.')
    } else {
      if (bangs > 1) warn('voice', 'It has more than one exclamation point.')
      if (emoji > 2) warn('voice', 'It has more than two emoji.')
    }
  }

  return { blocks, warnings }
}

/** The blocks as one short sentence for a refusal or a log line. */
export function emailCheckSummary(result: EmailCheckResult): string {
  return result.blocks.map((b) => b.detail).join(' ')
}
