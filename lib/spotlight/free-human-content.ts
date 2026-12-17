// FREE HUMAN THEME KIT SPOTLIGHT CONTENT. PURE.
// What the six Spotlight layouts (components/spotlight/free-human-layouts.tsx) show: the hero, the descriptor, the ways in
// and the featured item. The Free Human design has no Spotlight board, so the structure is the Temple kit's six layouts and
// the words are written to the voice guide: no free promise, no price, no count, no cadence, no em dash. The thirteen profiles
// share ONE type system and ONE set of words and differ by accent only, so the profile decides a single thing here: which
// accent the page wears. Every layout works for every profile.

import type { DoorStyle } from '@/lib/spotlight/door-style'
import { FREE_HUMAN_PROFILES } from '@/lib/theme/free-human'
import { freeHumanPhotoSrc } from '@/lib/sites/free-human-photos'
import { sampleDates } from '@/lib/spotlight/sample-dates'

type ProfileId = keyof typeof FREE_HUMAN_PROFILES
type DoorKey = 'book' | 'learn' | 'gather' | 'belong' | 'sell' | 'publish'

interface Door { key: DoorKey; title: string; meta: string; href: string; /** How the owner drew this link (LIVE-2487): a card when unset. */ style?: DoorStyle }
interface DateRow { mon: string; day: number; title: string; time: string; where: string; seatsLeft?: number }
interface Offering { name: string; minutes: number; /** Null: priced on request, shown as "Ask". */ price: number | null; photo: string }
interface Pair { title: string; em: string }

export interface FreeHumanSpotlightContent {
  profile: ProfileId
  name: string
  descriptor: string
  hero: { eyebrow: string; title: string; em: string; body: string; photo: string; pos: string }
  /** The Profile layout's round portrait. */
  portrait: string
  cta: { label: string; href: string }
  doors: Door[]
  featured: { eyebrow: string; title: string; meta: string; cta: string; href: string }
  dates: DateRow[]
  gatherings: Pair
  offeringsLabel: string
  offeringsHead: Pair
  offerings: Offering[]
  gift: { label: string; title: string; cta: string; href: string } | null
  letter: (Pair & { action: string }) | null
  quote: { text: string; who: string; role: string } | null
}

const DOORS: Door[] = [
  { key: 'belong', title: 'Join the circle', meta: 'Join in any month', href: '/membership' },
  { key: 'learn', title: 'The year-round program', meta: 'A live circle each season', href: '/programs' },
  { key: 'gather', title: 'Come to a gathering', meta: 'Circles, moons and suppers', href: '/gatherings' },
  { key: 'book', title: 'Book a workshop', meta: 'Small groups, long pauses', href: '/book' },
  { key: 'sell', title: 'Visit the shop', meta: 'Things made by hand', href: '/shop' },
  { key: 'publish', title: 'The library', meta: 'Words for the wild work', href: '/library' },
]

const SAMPLE_DATES = sampleDates([0, 9, 16])
const SESSIONS: Offering[] = [
  { name: 'Name the workshop', minutes: 90, price: null, photo: 'light-honey-spoon' },
  { name: 'Name the next one', minutes: 60, price: null, photo: 'fq-boc-beach-yoga' },
  { name: 'Name one more', minutes: 60, price: null, photo: 'fq-boc-craft-table' },
]

const DATES: DateRow[] = [
  { mon: SAMPLE_DATES[0]!.mon, day: SAMPLE_DATES[0]!.day, title: 'New moon circle', time: '7:00 PM', where: 'The long room' },
  { mon: SAMPLE_DATES[1]!.mon, day: SAMPLE_DATES[1]!.day, title: 'Honey and bread supper', time: '6:00 PM', where: 'The garden table', seatsLeft: 3 },
  { mon: SAMPLE_DATES[2]!.mon, day: SAMPLE_DATES[2]!.day, title: 'Turning of the season', time: '4:30 PM', where: 'By the sea' },
]

function isFreeHumanProfile(id: unknown): id is ProfileId {
  return typeof id === 'string' && Object.hasOwn(FREE_HUMAN_PROFILES, id)
}

/** Everything a Free Human layout shows. `sample` fills the dates, sessions, quote and letter; a live page passes false and
 *  gets none of them, so no invented date, price or testimonial ships. */
export function freeHumanSpotlightContent(profile: string, opts: { name?: string; sample?: boolean; photo?: string } = {}): FreeHumanSpotlightContent {
  const id: ProfileId = isFreeHumanProfile(profile) ? profile : 'general'
  const sample = opts.sample !== false
  const first = DATES[0]!
  return {
    profile: id,
    name: opts.name ?? 'Your Circle',
    descriptor: 'Movement · Ritual · The village',
    hero: {
      // Coaching copy, the same line the Honey website Home opens on (owner 2026-11-18: "Make every Frequency theme FULLY generic
      // with copy that coaches them what to write").
      eyebrow: 'Name what is opening next',
      title: 'Say what you help people',
      em: 'feel or do.',
      body: 'Name who this is for and the thing they are missing. Two sentences is plenty.',
      photo: opts.photo ?? freeHumanPhotoSrc('fq-boc-circle-sunset'),
      pos: '50% 20%',
    },
    portrait: freeHumanPhotoSrc('fq-day-park-yoga'),
    cta: { label: 'Join the circle', href: '/membership' },
    doors: DOORS,
    featured: sample
      ? { eyebrow: 'Next gathering', title: first.title, meta: `${first.mon} ${first.day} · ${first.time} · ${first.where}`, cta: 'Reserve', href: '/gatherings' }
      : { eyebrow: 'Next gathering', title: 'Come to a gathering', meta: 'See the next dates', cta: 'Reserve', href: '/gatherings' },
    dates: sample ? DATES : [],
    gatherings: { title: 'What is', em: 'coming up.' },
    offeringsLabel: 'Workshops and sessions',
    offeringsHead: { title: 'Go deeper,', em: 'at your pace.' },
    offerings: sample ? SESSIONS.map((s) => ({ ...s, photo: freeHumanPhotoSrc(s.photo) })) : [],
    gift: sample ? { label: 'Gift', title: 'Give someone a season', cta: 'Choose', href: '/gift' } : null,
    letter: sample ? { title: 'A letter when there is', em: 'something to say.', action: '/join' } : null,
    quote: sample ? { text: 'I walked in carrying everything and walked out lighter.', who: 'A member', role: 'Came to the new moon circle' } : null,
  }
}
