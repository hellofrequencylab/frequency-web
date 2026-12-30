// THE STARTER PLANS (owner 2026-12-30, "use the checklist function as a lead funnel"). The small "Try the workflow"
// box on an app page (/tools/<app>) becomes a short worksheet a visitor fills in for their own group, event or
// business. It keeps itself in the browser as they type. "Email me my plan" sends them a clean copy with one button,
// Keep building, which opens the real builder with their answers already in. Plan doc:
// https://claude.ai/artifact/BUS7jEE2fDdW4Rc2p9WkfY
//
// One entry per app: the prompts, and how the answers become that app's builder draft. PURE and client-safe: the
// worksheet, the server action, the plan email and the follow-ups all read this one file, so a prompt's wording and
// a field's limit live in one place. Apps without an entry keep the plain checklist.

import type { FeatureDraft } from '@/lib/feature-builder/draft'
import type { FeatureId } from '@/lib/feature-builder/catalog'

export type StarterAppId = 'events' | 'circles' | 'spot' | 'book' | 'web' | 'drive'

export type PromptKind = 'text' | 'long' | 'date' | 'time' | 'choice' | 'list'

export interface Prompt {
  key: string
  /** The question, as the worksheet asks it. */
  label: string
  kind: PromptKind
  placeholder?: string
  /** A choice's options, in order. */
  options?: readonly string[]
  /** How many lines a list asks for. */
  lines?: number
  /** The longest answer kept, per line for a list. */
  max: number
}

export interface StarterPlan {
  app: StarterAppId
  /** The plan's name: the worksheet's heading and the email's subject. */
  title: string
  /** What the Keep building button says. */
  keepBuilding: string
  prompts: readonly Prompt[]
  /** Where Keep building goes, and the quick builder whose draft the answers fill (none for a builder that has no
   *  draft to fill yet: the visitor still lands in the right place). */
  builder: { href: string; feature?: FeatureId; signIn?: boolean }
  /** The answers as that builder's draft. Only filled keys; the builder's own cleanDraft trims and checks them. */
  toDraft?: (a: Answers) => FeatureDraft
}

export type Answers = Record<string, string>

const DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const

const PLANS: Record<StarterAppId, StarterPlan> = {
  events: {
    app: 'events',
    title: 'Event plan',
    keepBuilding: 'Keep building your event',
    builder: { href: '/post-your-event', feature: 'event' },
    prompts: [
      { key: 'title', label: 'What is it called?', kind: 'text', placeholder: 'Saturday sunrise walk', max: 120 },
      { key: 'date', label: 'What day?', kind: 'date', max: 10 },
      { key: 'time', label: 'What time does it start?', kind: 'time', max: 5 },
      { key: 'place', label: 'Where do people meet?', kind: 'text', placeholder: 'Moonlight Beach, by the lifeguard tower', max: 160 },
      { key: 'capacity', label: 'How many people can come?', kind: 'text', placeholder: '20', max: 6 },
      { key: 'line', label: 'One line on what to expect', kind: 'text', placeholder: 'An easy hour on the sand, coffee after', max: 300 },
      { key: 'bring', label: 'What should people bring?', kind: 'text', placeholder: 'Water and a light layer', max: 160 },
      { key: 'host', label: 'Who greets people at the start?', kind: 'text', placeholder: 'Me, with Sam as backup', max: 120 },
    ],
    toDraft: (a) => ({ title: a.title, date: a.date, time: a.time, place: a.place, capacity: (a.capacity ?? '').replace(/\D/g, ''), line: a.line }),
  },
  circles: {
    app: 'circles',
    title: 'First meeting plan',
    keepBuilding: 'Keep building your Circle',
    builder: { href: '/circles/new', signIn: true },
    prompts: [
      { key: 'name', label: 'What is the group called?', kind: 'text', placeholder: 'North County Book Club', max: 80 },
      { key: 'topic', label: 'What do you do together?', kind: 'text', placeholder: 'Read one book a month and talk it over', max: 200 },
      { key: 'who', label: 'Who is it for?', kind: 'text', placeholder: 'Neighbors who miss reading with other people', max: 200 },
      { key: 'access', label: 'Who can find it?', kind: 'choice', options: ['Anyone nearby can find and join', 'Only people I invite'], max: 40 },
      { key: 'day', label: 'What day do you meet?', kind: 'choice', options: DAYS, max: 10 },
      { key: 'time', label: 'What time?', kind: 'time', max: 5 },
      { key: 'place', label: 'Where do you meet?', kind: 'text', placeholder: 'The back room at the library', max: 160 },
      { key: 'invites', label: 'The first three people to invite', kind: 'list', lines: 3, placeholder: 'A name', max: 60 },
      { key: 'host', label: 'Host and backup contact', kind: 'text', placeholder: 'Me, with Jo as backup', max: 120 },
    ],
  },
  spot: {
    app: 'spot',
    title: 'Profile plan',
    keepBuilding: 'Keep building your Spotlight',
    builder: { href: '/free-spotlight', feature: 'spotlight' },
    prompts: [
      { key: 'name', label: 'The name people know you by', kind: 'text', placeholder: 'Jordan Lee', max: 80 },
      { key: 'line', label: 'One line on what you do', kind: 'text', placeholder: 'I run small sound baths in Encinitas', max: 300 },
      { key: 'links', label: 'Your links, most important first', kind: 'list', lines: 3, placeholder: 'https://', max: 300 },
      { key: 'where', label: 'Where will people see it first?', kind: 'choice', options: ['A card or tag I hand out', 'My social bio', 'An email signature', 'Flyers and posters'], max: 40 },
      { key: 'next', label: 'What should a visitor do next?', kind: 'text', placeholder: 'Book a session', max: 120 },
    ],
    toDraft: (a) => ({ name: a.name, line: a.line, link: (a.links ?? '').split('\n')[0] ?? '' }),
  },
  book: {
    app: 'book',
    title: 'Booking menu',
    keepBuilding: 'Keep building your booking page',
    builder: { href: '/launch-your-business' },
    prompts: [
      { key: 'business', label: 'Business name', kind: 'text', placeholder: 'Shoreline Bodywork', max: 80 },
      { key: 'services', label: 'Your services, with length and price', kind: 'list', lines: 3, placeholder: 'Deep tissue, 60 min, $90', max: 120 },
      { key: 'buffer', label: 'Time between appointments', kind: 'choice', options: ['None', '10 minutes', '15 minutes', '30 minutes'], max: 20 },
      { key: 'hours', label: 'Your hours', kind: 'text', placeholder: 'Tue to Sat, 9 to 5', max: 120 },
      { key: 'notice', label: 'How much notice before a booking?', kind: 'choice', options: ['Same day is fine', '24 hours', '48 hours', 'A week'], max: 20 },
      { key: 'ask', label: 'What do you ask a new client?', kind: 'text', placeholder: 'Any injuries I should know about?', max: 200 },
    ],
  },
  web: {
    app: 'web',
    title: 'Site plan',
    keepBuilding: 'Keep building your website',
    builder: { href: '/launch-your-website', feature: 'website' },
    prompts: [
      { key: 'name', label: 'Business or project name', kind: 'text', placeholder: 'Shoreline Bodywork', max: 80 },
      { key: 'headline', label: 'What you offer, in one line', kind: 'text', placeholder: 'Massage that meets you where you are', max: 120 },
      { key: 'about', label: 'A few lines about you', kind: 'long', placeholder: 'Who you are, who you help, and why', max: 600 },
      { key: 'pages', label: 'The pages you need', kind: 'list', lines: 3, placeholder: 'Services', max: 40 },
      { key: 'action', label: 'The one thing a visitor should do', kind: 'choice', options: ['Book a time', 'Buy something', 'Join or sign up', 'Get in touch'], max: 30 },
      { key: 'domain', label: 'Your web address, if you have one', kind: 'text', placeholder: 'shorelinebodywork.com', max: 80 },
    ],
    toDraft: (a) => ({ name: a.name, headline: a.headline, about: a.about }),
  },
  drive: {
    app: 'drive',
    title: 'First email plan',
    keepBuilding: 'Keep building your email',
    builder: { href: '/email-marketing', feature: 'email' },
    prompts: [
      { key: 'from', label: 'Who is it from?', kind: 'text', placeholder: 'Shoreline Bodywork', max: 80 },
      { key: 'to', label: 'Who is it to?', kind: 'choice', options: ['Past clients', 'People who came to an event', 'Everyone on my list', 'A few friends first'], max: 40 },
      { key: 'subject', label: 'Subject line', kind: 'text', placeholder: 'Two openings this Saturday', max: 140 },
      { key: 'body', label: 'The one thing to say', kind: 'long', placeholder: 'Keep it short. One idea, one reason to care.', max: 1200 },
      { key: 'button', label: 'What the button says', kind: 'text', placeholder: 'Book a time', max: 40 },
      { key: 'when', label: 'When it goes out', kind: 'choice', options: ['Tuesday morning', 'Thursday morning', 'Saturday morning', 'Right away'], max: 20 },
    ],
    toDraft: (a) => ({ from: a.from, subject: a.subject, body: a.body }),
  },
}

export const STARTER_APPS = Object.keys(PLANS) as StarterAppId[]

export function isStarterApp(v: unknown): v is StarterAppId {
  return typeof v === 'string' && Object.hasOwn(PLANS, v)
}

export function starterPlan(app: StarterAppId): StarterPlan {
  return PLANS[app]
}

const oneLine = (v: unknown, max: number) =>
  typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** The answers kept for a plan: only its own keys, each trimmed to its shape and limit, blanks dropped. A list keeps
 *  up to its line count, one per line. A choice keeps only one of its options. Anything else is dropped. */
export function cleanAnswers(app: StarterAppId, raw: unknown): Answers {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {}
  const out: Answers = {}
  for (const p of PLANS[app].prompts) {
    const v = src[p.key]
    let kept = ''
    if (p.kind === 'list') {
      const lines = typeof v === 'string' ? v.split('\n') : []
      kept = lines.map((l) => oneLine(l, p.max)).slice(0, p.lines ?? 3).join('\n').replace(/\n+$/, '')
    } else if (p.kind === 'long') {
      kept = typeof v === 'string' ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim().slice(0, p.max) : ''
    } else if (p.kind === 'choice') {
      kept = typeof v === 'string' && (p.options ?? []).includes(v) ? v : ''
    } else if (p.kind === 'date') {
      kept = typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : ''
    } else if (p.kind === 'time') {
      kept = typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : ''
    } else {
      kept = oneLine(v, p.max)
    }
    if (kept.replace(/\n/g, '').trim()) out[p.key] = kept
  }
  return out
}

/** True when a prompt has an answer (a list with at least one line). */
export function answered(p: Prompt, a: Answers): boolean {
  return !!(a[p.key] ?? '').replace(/\n/g, '').trim()
}

/** How many prompts are answered, of how many. */
export function progress(app: StarterAppId, a: Answers): { done: number; total: number } {
  const prompts = PLANS[app].prompts
  return { done: prompts.filter((p) => answered(p, a)).length, total: prompts.length }
}

/** An answer as a person reads it: a date in words, a 24-hour time as 7:00 PM, a list joined by commas. */
export function readable(p: Prompt, value: string): string {
  if (p.kind === 'date') {
    const [y, m, d] = value.split('-').map(Number)
    const when = new Date(Date.UTC(y, m - 1, d))
    return Number.isNaN(when.getTime()) ? value : when.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' })
  }
  if (p.kind === 'time') {
    const [h, min] = value.split(':').map(Number)
    return `${((h + 11) % 12) + 1}:${String(min).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
  }
  if (p.kind === 'list') return value.split('\n').filter((l) => l.trim()).join(', ')
  return value
}

/** The plan as plain text: the copy, print and email text body. Unanswered prompts go under "Still to decide". */
export function planText(app: StarterAppId, a: Answers): string {
  const plan = PLANS[app]
  const done = plan.prompts.filter((p) => answered(p, a))
  const open = plan.prompts.filter((p) => !answered(p, a))
  return [
    plan.title,
    '',
    ...done.map((p) => `${p.label}\n  ${readable(p, a[p.key])}`),
    ...(open.length ? ['', 'Still to decide', ...open.map((p) => `- ${p.label}`)] : []),
  ].join('\n')
}

/** The builder draft Keep building fills, or null when this app's builder takes no draft. Blanks are left out, so a
 *  carried draft never empties a field the builder already holds. */
export function builderDraft(app: StarterAppId, a: Answers): { feature: FeatureId; draft: FeatureDraft } | null {
  const plan = PLANS[app]
  if (!plan.builder.feature || !plan.toDraft) return null
  const draft = Object.fromEntries(Object.entries(plan.toDraft(a)).filter(([, v]) => typeof v === 'string' && v.trim()))
  return { feature: plan.builder.feature, draft }
}

/** The Circle wizard's brief from a first meeting plan: the topic, who it is for, and the rhythm in words. */
export function circleBrief(a: Answers): { topic: string; who: string; cadence: string } {
  const plan = PLANS.circles
  const at = (k: string) => {
    const p = plan.prompts.find((x) => x.key === k)
    return p && a[k] ? readable(p, a[k]) : ''
  }
  const when = [at('day') && `Every ${at('day')}`, at('time') && `at ${at('time')}`, at('place') && `at ${at('place')}`].filter(Boolean).join(' ')
  const topic = [a.name, a.topic].filter(Boolean).join(': ')
  return { topic, who: a.who ?? '', cadence: when }
}
