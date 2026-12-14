// THE DEEP READ (owner 2026-12-14: "dig deep into their working styles, strengths, weaknesses, communication
// style and compatibility with other charts"). PURE: from a stored birth sky to plain, work-only sentences.
//
// One person: working style (Human Design type and authority, Sun modality, the 6th house), strengths (defined
// channels and centers, Midheaven, Jupiter), edges (the type's not-self signal, open centers, South Node,
// Saturn), communication (Mercury, the Throat) and environment (the Color of the Design North Node).
// A pair: how they talk, how they decide, energy and pace, the channels they light up together, who amplifies
// whom, shared blind spots, and a short working agreement built from all of it.
//
// Work only: never Venus, and Mars only as a person's own "Drive" line elsewhere; no pair reading uses either.

import { SIGN_INFO, type Element, type ZodiacSign } from '@/lib/astrology/signs'
import { signFromLongitude } from '@/lib/astrology/chart-data'
import { CENTER_LABEL, humanDesignFromSky, pairHumanDesign, type CenterId, type HumanDesignChart } from '@/lib/astrology/human-design'
import { norm360, type BirthSky } from '@/lib/astrology/sky-data'
import { aspectScore } from '@/lib/astrology/synastry'
import { workReading } from '@/lib/astrology/work-reading'
import { HD_AUTHORITY_TRAIT } from '@/lib/astrology/personality'

/** label = what it means, in plain words; source = the chart placement it comes from, shown small. */
type DeepItem = { label: string; text: string; source?: string }
/** lead = how many items show before the rest fold under "more" (the strongest come first). */
type DeepSection = { key: string; title: string; items: DeepItem[]; lead?: number }

// ── Human Design tables, in work terms ──

const TYPE_WORK: Record<HumanDesignChart['type'], { style: string; signal: string; tip: string }> = {
  Manifestor: {
    style: 'starts things. Works in bursts of momentum, best with room to move and nobody asking for permission slips',
    signal: 'anger, when people block or slow them down',
    tip: 'tell people before acting, and the resistance drops away',
  },
  Generator: {
    style: 'the steady builder. Deep, lasting work energy for whatever genuinely lights them up',
    signal: 'frustration, when stuck in work that does not light them up',
    tip: 'bring them things to respond to rather than asking them to start from nothing',
  },
  'Manifesting Generator': {
    style: 'fast and multi-track. Responds, then moves quickly, often finding the shortcut by skipping steps',
    signal: 'frustration and anger, when slowed down or made to go step by step for no reason',
    tip: 'let them respond, then have them tell people before they sprint',
  },
  Projector: {
    style: 'the guide. Sees how people and systems work and how to make them work better',
    signal: 'bitterness, when their guidance is not asked for or not recognized',
    tip: 'invite their read before decisions, and protect their rest: they do not run on constant energy',
  },
  Reflector: {
    style: 'the mirror. Reads the health of the whole team better than anyone',
    signal: 'disappointment, when the team or the place is not right',
    tip: 'give big decisions time, about a month, and put them in a place that feels good',
  },
}

const DECIDE: Record<string, string> = {
  Emotional: 'needs time. Do not ask for an answer in the meeting; ask again after they have slept on it',
  Sacral: 'answers from the gut. Ask a clear yes or no question and trust the first response',
  Splenic: 'knows in the moment. Their first instinct is the answer, and it will not repeat later',
  'Ego Manifested': 'decides by what they want and will commit to. Their word is the decision',
  'Ego Projected': 'decides by what they want and will commit to, out loud with someone they trust',
  'Self-Projected': 'talks it out. They hear the answer in their own voice, so give them someone to talk to',
  'Mental (outer authority)': 'needs sounding boards. Let them talk it through with a few people in different settings',
  Lunar: 'needs about a month for big decisions, and several conversations along the way',
}

const CENTER_DEPTH: Record<CenterId, { defined: string; open: string }> = {
  Head: { defined: 'a steady source of questions and inspiration', open: 'can chase other people\'s questions; not every question needs their answer' },
  Ajna: { defined: 'a reliable way of thinking things through', open: 'sees every side, but can fake certainty to look sure' },
  Throat: { defined: 'a consistent voice that gets heard', open: 'can talk to get attention; their words land best when invited' },
  G: { defined: 'a clear sense of direction and who they are', open: 'takes on the identity of the place, so the right room and people matter a lot' },
  Heart: { defined: 'willpower, and promises they keep', open: 'can overpromise to prove their worth; they have nothing to prove' },
  Sacral: { defined: 'sustainable work energy when the work is right', open: 'can work past empty because they borrow others\' energy; needs a clear stopping point' },
  SolarPlexus: { defined: 'emotional depth; clarity comes in waves over time', open: 'reads the room and feels the team\'s mood, and can avoid hard conversations' },
  Spleen: { defined: 'instant instinct for timing and what is safe', open: 'can hold on to what is not good for them: projects, habits, roles' },
  Root: { defined: 'handles pressure steadily', open: 'can rush to get rid of pressure; deadlines feel louder than they are' },
}

const CENTER_ENERGY: Record<CenterId, string> = {
  Head: 'inspiration and pressure to know', Ajna: 'way of thinking', Throat: 'voice', G: 'sense of direction',
  Heart: 'willpower', Sacral: 'work energy', SolarPlexus: 'emotions', Spleen: 'instincts', Root: 'drive under pressure',
}

const authLabel = (auth: string) => (auth.includes('authority') ? auth.replace(/^Mental \(outer authority\)$/, 'Mental, outer authority') : `${auth} authority`)

const CHANNEL_GIFT: Record<string, string> = {
  '1-8': 'Inspiration: leads by creative example',
  '2-14': 'The Beat: keeps resources moving in the right direction',
  '3-60': 'Mutation: breakthroughs that arrive in pulses, out of limits',
  '4-63': 'Logic: tests ideas and finds the formula',
  '5-15': 'Rhythm: sets the steady flow and routines',
  '6-59': 'Intimacy: builds close, trusting working bonds fast',
  '7-31': 'The Alpha: the leader a group chooses to follow',
  '9-52': 'Concentration: deep focus and patience with detail',
  '10-20': 'Awakening: acts with integrity in the moment',
  '10-34': 'Exploration: follows their own convictions with real power',
  '10-57': 'Perfected Form: an instinct for getting the form right',
  '11-56': 'Curiosity: turns ideas into stories people remember',
  '12-22': 'Openness: social grace; moves people with voice and mood',
  '13-33': 'The Prodigal: listens, remembers, and passes on the lesson',
  '16-48': 'The Wavelength: mastery through practice and depth',
  '17-62': 'Acceptance: organizes facts into clear opinions and detail',
  '18-58': 'Judgment: spots what to fix and loves making it better',
  '19-49': 'Synthesis: senses what people need and sets fair principles',
  '20-34': 'Charisma: gets things done now, visibly',
  '20-57': 'The Brainwave: says the intuitive insight in the moment',
  '21-45': 'Money: manages resources and the material side',
  '23-43': 'Structuring: original insight, explained simply',
  '24-61': 'Awareness: thinks deeply until the insight lands',
  '25-51': 'Initiation: courage to jump first and start something new',
  '26-44': 'Surrender: sells, persuades, remembers what worked',
  '27-50': 'Preservation: takes care of people and keeps values alive',
  '28-38': 'Struggle: fights for what matters and finds purpose in it',
  '29-46': 'Discovery: commits fully and succeeds where others quit',
  '30-41': 'Recognition: feels the next new experience and fuels the dream',
  '32-54': 'Transformation: ambition, and an eye for who can rise',
  '35-36': 'Transitoriness: learns by doing, and does a lot',
  '37-40': 'Community: holds the crew together; fair deals and support',
  '39-55': 'Emoting: stirs spirit and creative moods in others',
  '42-53': 'Maturation: sees cycles through from start to finish',
  '47-64': 'Abstraction: makes sense of what happened',
}

const MODALITY_WORK = {
  cardinal: 'a starter: gets things going and sets direction',
  fixed: 'a sustainer: holds steady and sees things through',
  mutable: 'an adapter: flexes, connects and finishes',
} as const

const MERCURY_ELEMENT: Record<Element, string> = {
  fire: 'fast and direct; says it straight and moves on',
  earth: 'concrete and practical; wants the plan, the numbers and the next step',
  air: 'ideas first; thinks by talking and loves the back-and-forth',
  water: 'intuitive and feeling-led; picks up what is not said',
}

/** How to ask each type for something, so "Best way to ask" is its own advice, not the decision line again. */
const ASK_BY_TYPE: Record<HumanDesignChart['type'], string> = {
  Manifestor: 'say the outcome you need and leave them free to get there; expect a heads-up from them before they move',
  Generator: 'bring a clear yes or no question they can respond to, not a blank page',
  'Manifesting Generator': 'bring a clear yes or no question, then let them run with it their way',
  Projector: 'invite them: ask for their read instead of assigning the task',
  Reflector: 'give them time, and talk it over more than once before you need the answer',
}

/** "Inspiration" and "leads by creative example" from the channel table. */
function channelGift(ch: string): { name: string; text: string } | null {
  const g = CHANNEL_GIFT[ch]
  if (!g) return null
  const [name, ...rest] = g.split(': ')
  return { name, text: rest.join(': ') || name }
}

const cap = (t: string) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t)

// Environment: the Color of the Design North Node (6 Colors per line), Left tones 1-3 and Right tones 4-6.
const ENVIRONMENT = [
  { name: 'Caves', left: 'Selective', right: 'Blending', text: 'small, protected spaces with a few trusted people, back to the wall' },
  { name: 'Markets', left: 'Internal', right: 'External', text: 'places with exchange and people moving through: cafés, coworking floors, events' },
  { name: 'Kitchens', left: 'Wet', right: 'Dry', text: 'places where things get made and mixed: studios, workshops, a shared table' },
  { name: 'Mountains', left: 'Active', right: 'Passive', text: 'high, open places with a view and room to see what is coming' },
  { name: 'Valleys', left: 'Narrow', right: 'Wide', text: 'calm, sheltered places away from the noise, with a long view of the work' },
  { name: 'Shores', left: 'Natural', right: 'Artificial', text: 'edge places between two worlds: near water, transitions, where things meet' },
] as const

const LINE_ARC = 360 / 64 / 6
const WHEEL_START = 302

export function environmentOf(sky: BirthSky): { name: string; side: string; text: string } | null {
  if (sky.precision !== 'timed' || !sky.design) return null
  const inLine = norm360(sky.design.northNode - WHEEL_START) % LINE_ARC
  const colorArc = LINE_ARC / 6
  const color = Math.min(5, Math.floor(inLine / colorArc))
  const tone = Math.min(5, Math.floor((inLine - color * colorArc) / (colorArc / 6)))
  const e = ENVIRONMENT[color]
  return { name: e.name, side: tone < 3 ? e.left : e.right, text: e.text }
}

const partText = (sky: BirthSky, birthDate: string, key: string) => workReading(sky, birthDate)?.parts.find((p) => p.key === key) ?? null
const sign = (lon: number): ZodiacSign => signFromLongitude(lon)

/** One person's deep read. Null without a sky. PURE. */
export function deepReading(sky: BirthSky | null, birthDate: string | null): DeepSection[] | null {
  if (!sky || !birthDate) return null
  const hd = humanDesignFromSky(sky)
  const part = (key: string) => partText(sky, birthDate, key)
  const sun = SIGN_INFO[sign(sky.personality.sun)]
  const merc = SIGN_INFO[sign(sky.personality.mercury)]
  const env = environmentOf(sky)
  const push = (items: DeepItem[], label: string, text: string | null | undefined, source?: string) => { if (text) items.push({ label, text, ...(source ? { source } : {}) }) }

  const style: DeepItem[] = []
  if (hd) {
    push(style, 'How they start work', `${TYPE_WORK[hd.type].style}.`, hd.type)
    push(style, 'How they decide', `${DECIDE[hd.authority] ?? HD_AUTHORITY_TRAIT[hd.authority] ?? ''}.`, authLabel(hd.authority))
    push(style, 'Their role in a group', part('hdProfile')?.text ? `${part('hdProfile')!.text}.` : null, `Profile ${hd.profile}`)
  }
  push(style, 'Core drive', `${MODALITY_WORK[sun.modality]}; ${part('sun')?.text ?? ''}.`, `${sun.label} Sun`)
  push(style, 'Daily work', part('house6') ? `${part('house6')!.text}.` : null, '6th house')
  push(style, 'Pace', part('moon') ? `${part('moon')!.text}.` : null, 'Moon')

  // Strongest first: channels (fixed gifts), then the public role and growth, then defined centers.
  const strengths: DeepItem[] = []
  for (const ch of hd?.channels ?? []) {
    const g = channelGift(ch)
    if (g) push(strengths, g.name, `${g.text}.`, `Channel ${ch}`)
  }
  push(strengths, 'Public role', part('midheaven') ? `${part('midheaven')!.text}.` : null, 'Midheaven')
  push(strengths, 'Where luck comes from', part('jupiter') ? `${part('jupiter')!.text}.` : null, 'Jupiter')
  for (const c of hd?.definedCenters ?? []) push(strengths, cap(CENTER_ENERGY[c]), `${CENTER_DEPTH[c].defined}.`, `Defined ${CENTER_LABEL[c]}`)

  const edges: DeepItem[] = []
  if (hd) push(edges, 'When it goes wrong', `${TYPE_WORK[hd.type].signal}. The fix: ${TYPE_WORK[hd.type].tip}.`, hd.type)
  push(edges, 'Hardest on themselves', part('saturn') ? `${part('saturn')!.text}.` : null, 'Saturn')
  push(edges, 'Comfort zone', part('southNode') ? `${part('southNode')!.text}.` : null, 'South Node')
  for (const c of hd?.openCenters ?? []) push(edges, cap(CENTER_ENERGY[c]), `${CENTER_DEPTH[c].open}.`, `Open ${CENTER_LABEL[c]}`)

  // The Throat already shows under Strengths (defined) or Edges (open), and the decision line under Working
  // style, so Communication carries only what is its own.
  const talk: DeepItem[] = []
  push(talk, 'How they talk', `${part('mercury')?.text ?? MERCURY_ELEMENT[merc.element]}.`, `${merc.label} Mercury`)
  if (hd) push(talk, 'Best way to ask', `${ASK_BY_TYPE[hd.type]}.`, hd.type)

  const place: DeepItem[] = []
  if (env) push(place, 'Best setting', `thrives in ${env.text}.`, `${env.name}, ${env.side}`)
  push(place, 'Growth path', part('northNode') ? `${part('northNode')!.text}.` : null, 'North Node')

  return [
    { key: 'style', title: 'Working style', items: style },
    { key: 'strengths', title: 'Strengths', items: strengths, lead: 4 },
    { key: 'edges', title: 'Edges to watch', items: edges, lead: 4 },
    { key: 'talk', title: 'Communication', items: talk },
    { key: 'place', title: 'Where they thrive', items: place },
  ].filter((s) => s.items.length > 0)
}

// ── The pair ──

const ELEMENT_TALK: Record<string, string> = {
  same: 'you talk in the same register, so things land the first time',
  easy: 'your styles feed each other: one sparks, the other runs with it',
  translate: 'you process differently, so restate what you heard before you act on it',
}
const ELEMENT_EASY = new Set(['fire|air', 'air|fire', 'earth|water', 'water|earth'])

/** The deep read for two people, by name. Null unless both have a timed sky. PURE. */
export function deepPairReading(
  a: { name: string; sky: BirthSky | null; birthDate: string | null },
  b: { name: string; sky: BirthSky | null; birthDate: string | null },
): DeepSection[] | null {
  if (!a.sky || !b.sky || !a.birthDate || !b.birthDate) return null
  const hdA = humanDesignFromSky(a.sky)
  const hdB = humanDesignFromSky(b.sky)
  const first = (n: string) => n.split(' ')[0]
  const A = first(a.name)
  const B = first(b.name)
  const sections: DeepSection[] = []

  // How you talk
  const mA = SIGN_INFO[sign(a.sky.personality.mercury)]
  const mB = SIGN_INFO[sign(b.sky.personality.mercury)]
  const rel = mA.element === mB.element ? 'same' : ELEMENT_EASY.has(`${mA.element}|${mB.element}`) ? 'easy' : 'translate'
  const talk: DeepItem[] = [
    { label: `${A}: ${mA.label} Mercury`, text: `${MERCURY_ELEMENT[mA.element]}.` },
    { label: `${B}: ${mB.label} Mercury`, text: `${MERCURY_ELEMENT[mB.element]}.` },
    { label: 'Together', text: `${ELEMENT_TALK[rel]}${aspectScore(a.sky.personality.mercury, b.sky.personality.mercury) >= 0.75 ? ', and your Mercuries are in direct aspect, so you finish each other\'s thoughts' : ''}.` },
  ]
  if (hdA && hdB) {
    const tA = hdA.definedCenters.includes('Throat')
    const tB = hdB.definedCenters.includes('Throat')
    if (tA !== tB) talk.push({ label: 'Who carries the voice', text: `${tA ? A : B} has the defined Throat, so ${tA ? A : B} usually speaks for the pair; make room for ${tA ? B : A} to be invited in.` })
    else if (!tA) talk.push({ label: 'Who carries the voice', text: 'neither of you has a defined Throat, so write decisions down and decide who announces them.' })
  }
  sections.push({ key: 'talk', title: 'How you talk', items: talk })

  if (hdA && hdB) {
    // How you decide
    sections.push({
      key: 'decide', title: 'How you decide', items: [
        { label: `${A}, ${authLabel(hdA.authority)}`, text: `${DECIDE[hdA.authority] ?? ''}.` },
        { label: `${B}, ${authLabel(hdB.authority)}`, text: `${DECIDE[hdB.authority] ?? ''}.` },
        ...(hdA.authority !== hdB.authority && (hdA.authority === 'Emotional' || hdB.authority === 'Emotional')
          ? [{ label: 'The rub', text: `${hdA.authority === 'Emotional' ? B : A} is often ready sooner, while ${hdA.authority === 'Emotional' ? A : B} needs time to get clear. Agree that big calls wait a day.` }]
          : []),
      ],
    })

    // Energy and pace
    const energy: DeepItem[] = [
      { label: `${A}: ${hdA.type}`, text: `${TYPE_WORK[hdA.type].style}.` },
      { label: `${B}: ${hdB.type}`, text: `${TYPE_WORK[hdB.type].style}.` },
    ]
    const sA = hdA.definedCenters.includes('Sacral')
    const sB = hdB.definedCenters.includes('Sacral')
    if (sA !== sB) energy.push({ label: 'Hours', text: `${sA ? A : B} has the defined Sacral and can outwork ${sA ? B : A}. Never measure ${sA ? B : A} by ${sA ? A : B}'s hours.` })
    sections.push({ key: 'energy', title: 'Energy and pace', items: energy })

    // Where you click and rub
    const p = pairHumanDesign(hdA, hdB)
    const click: DeepItem[] = [
      ...p.electromagnetic.map((ch) => ({ label: channelGift(ch)?.name ?? `Channel ${ch}`, text: `${channelGift(ch)?.text ?? ''}. Neither of you has it alone; it switches on when you work together.`, source: `Channel ${ch}, together` })),
      ...p.companionship.map((ch) => ({ label: channelGift(ch)?.name ?? `Channel ${ch}`, text: `${channelGift(ch)?.text ?? ''}. Shared ground you both stand on.`, source: `Channel ${ch}, both` })),
    ]
    if (click.length) sections.push({ key: 'click', title: 'What you switch on together', items: click })
    const rub: DeepItem[] = [
      ...p.compromise.map((c) => ({ label: channelGift(c.channel)?.name ?? `Channel ${c.channel}`, source: `Channel ${c.channel}`, text: `${c.holder === 'a' ? A : B} holds it whole and the other only half, so ${c.holder === 'a' ? B : A} tends to bend here. Name who leads.` })),
      ...p.dominance.map((c) => ({ label: channelGift(c.channel)?.name ?? `Channel ${c.channel}`, source: `Channel ${c.channel}`, text: `${c.holder === 'a' ? A : B} brings this alone (${channelGift(c.channel)?.text ?? c.channel}); let them lead it.` })),
    ]
    if (rub.length) sections.push({ key: 'rub', title: 'Who leads where', items: rub })

    // Who amplifies whom, and blind spots
    const amp: DeepItem[] = p.conditioning.map((c) => {
      const [has, open] = c.definedIn === 'a' ? [A, B] : [B, A]
      return { label: CENTER_LABEL[c.center], text: `${has} is defined here and ${open} is open, so ${open} feels ${has}'s ${CENTER_ENERGY[c.center]} turned up. Useful, as long as ${open} knows it is borrowed.` }
    })
    if (p.bothOpen.length) amp.push({ label: 'Shared blind spot', text: `neither of you has a defined ${p.bothOpen.map((c) => CENTER_LABEL[c]).join(', ')}. A third teammate who does fills the gap.` })
    if (amp.length) sections.push({ key: 'amplify', title: 'Who amplifies whom', items: amp })

    // Working agreement
    const deal: DeepItem[] = []
    if (hdA.type === 'Manifestor' || hdB.type === 'Manifestor' || hdA.type === 'Manifesting Generator' || hdB.type === 'Manifesting Generator') deal.push({ label: 'Inform first', text: 'whoever is about to move fast says so first.' })
    if (hdA.authority === 'Emotional' || hdB.authority === 'Emotional') deal.push({ label: 'Sleep on big calls', text: 'no big decision in the same conversation it came up.' })
    if (hdA.authority === 'Sacral' || hdB.authority === 'Sacral') deal.push({ label: 'Yes or no questions', text: `ask ${hdA.authority === 'Sacral' ? A : B} in yes or no form and trust the first answer.` })
    if (hdA.type === 'Projector' || hdB.type === 'Projector') deal.push({ label: 'Invite the guide', text: `ask ${hdA.type === 'Projector' ? A : B} for their read before the plan is set.` })
    if (rel === 'translate') deal.push({ label: 'Say it back', text: 'repeat back the ask in your own words before starting.' })
    if (p.compromise.length || p.dominance.length) deal.push({ label: 'Name the lead', text: 'for each project, say out loud who leads which part.' })
    if (deal.length) sections.push({ key: 'deal', title: 'Your working agreement', items: deal })
  }
  return sections
}
