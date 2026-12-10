// The Program kit: the asset slots every Program gets (Program Library, owner 2026-12-09).
//
// One template for every Program. A slot nobody has written shows its filler: a bracketed prompt with
// the Program's name dropped in, so a brand new Program reads as a complete, fill-in-the-blanks kit on
// day one. An image slot holds an uploaded picture's URL or its address on the site (`https://frequencylocal.com/programs/<program>/flyer.png`)
// for a picture that came in with the Program's design system (docs/DESIGN-SYSTEM-INTAKE.md). What staff write lives in `program_kit_items` (one row per Program and slot); this file is
// the only place the slots themselves are defined. PURE: no I/O here.

type KitSlotKind = 'text' | 'image' | 'link'
type KitStatus = 'filler' | 'draft' | 'ready'

interface KitSlotDef {
  key: string
  label: string
  kind: KitSlotKind
  /** The filler prompt. `{program}` becomes the Program's name. */
  filler: string
}

interface KitGroupDef {
  key: string
  label: string
  slots: readonly KitSlotDef[]
}

export const PROGRAM_KIT: readonly KitGroupDef[] = [
  {
    key: 'identity',
    label: 'Identity',
    slots: [
      { key: 'promise', label: 'One-line promise', kind: 'text', filler: '[One sentence: what someone gets from showing up to {program}.]' },
      { key: 'audience', label: "Who it's for", kind: 'text', filler: '[Who {program} is for, in plain words. Name two or three kinds of people.]' },
      { key: 'about', label: 'What it is', kind: 'text', filler: '[Three short sentences: what happens at {program}, how often, and how it feels.]' },
      { key: 'cover', label: 'Cover image', kind: 'image', filler: '[Cover image for {program}: wide, people together, no text on it.]' },
      { key: 'mark', label: 'Logo or mark', kind: 'image', filler: '[A simple mark for {program} that reads at small sizes.]' },
    ],
  },
  {
    key: 'format',
    label: 'Format',
    slots: [
      { key: 'size_cadence', label: 'Group size and rhythm', kind: 'text', filler: '[How many people a {program} Circle holds, how often it meets, and for how long.]' },
      { key: 'run_of_show', label: 'Run of show', kind: 'text', filler: '[The steps of one {program} session, in order, with minutes for each.]' },
      { key: 'ground_rules', label: 'Ground rules', kind: 'text', filler: '[Three to five rules every {program} Circle reads at its first session.]' },
      { key: 'season_plan', label: 'Season plan', kind: 'text', filler: '[What {program} Circles do week by week across one season, and which Journeys they use.]' },
    ],
  },
  {
    key: 'hosting',
    label: 'Hosting',
    slots: [
      { key: 'host_role', label: "The host's job", kind: 'text', filler: '[What a {program} host does before, during and after a session.]' },
      { key: 'host_training', label: 'Host training', kind: 'link', filler: '[Link to the Journey that trains a {program} host.]' },
      { key: 'first_meetup', label: 'First meetup checklist', kind: 'text', filler: '[What to bring, set up and say at the very first {program} session.]' },
    ],
  },
  {
    key: 'outreach',
    label: 'Getting the word out',
    slots: [
      { key: 'invite', label: 'Invite to copy', kind: 'text', filler: '[A short invite a host can text a friend to bring them to {program}.]' },
      { key: 'welcome_email', label: 'Welcome email', kind: 'text', filler: '[The email someone gets after joining a {program} Circle.]' },
      { key: 'weekly_reminder', label: 'Weekly reminder', kind: 'text', filler: '[The reminder that goes out the day before each {program} session.]' },
      { key: 'social_post', label: 'Social post', kind: 'text', filler: '[One post a host can share to fill their first {program} session.]' },
      { key: 'flyer', label: 'Flyer image', kind: 'image', filler: '[A flyer for {program} a venue can print or post.]' },
      { key: 'table_card', label: 'Table card', kind: 'image', filler: '[A card for the table with the {program} session flow and ground rules. It must print in black and white.]' },
      { key: 'session_post', label: 'Session post image', kind: 'image', filler: '[A square picture a host posts to invite people to the next {program} session.]' },
      { key: 'lesson_card', label: 'Lesson card', kind: 'image', filler: '[A card that carries one {program} lesson, made to share after a session.]' },
      { key: 'venue_pitch', label: 'Venue pitch', kind: 'text', filler: '[A short note asking a venue to host {program}, and what they get from it.]' },
    ],
  },
  {
    key: 'money',
    label: 'Money',
    slots: [
      { key: 'money_path', label: 'How it pays', kind: 'text', filler: '[How {program} earns: what is free, and which plan or course people move up to.]' },
    ],
  },
  {
    key: 'measures',
    label: 'Measures',
    slots: [
      { key: 'measures', label: 'What we measure', kind: 'text', filler: '[The three to five numbers that say {program} is working, with a first target for each.]' },
    ],
  },
]

export const KIT_SLOTS: readonly KitSlotDef[] = PROGRAM_KIT.flatMap((g) => g.slots)
export const KIT_SLOT_KEYS: ReadonlySet<string> = new Set(KIT_SLOTS.map((s) => s.key))

/** The standard launch to-do list a Program's Plan starts with. */
export const PROGRAM_TODO_TEMPLATE: readonly string[] = [
  'Write the identity slots in the kit',
  'Set the cover image and mark',
  'Write the run of show and ground rules',
  'Write the season plan',
  'Write the host guide and first meetup checklist',
  'Write the invite, welcome email and weekly reminder',
  'Pick the first venue and time',
  'Hold the first session',
  'Link the first Chapter',
  'Find a second host',
  'Read the numbers at the end of the season',
]

/** A row as stored in program_kit_items. */
export interface KitItemRow {
  slot: string
  body: string | null
  image_url: string | null
  link_url: string | null
  status: string | null
  updated_at?: string | null
}

export interface KitSlotView extends KitSlotDef {
  status: KitStatus
  body: string
  imageUrl: string | null
  linkUrl: string | null
  fillerText: string
  updatedAt: string | null
}

export function fillerFor(slot: Pick<KitSlotDef, 'filler'>, programName: string): string {
  return slot.filler.split('{program}').join(programName.trim() || 'this Program')
}

/** A slot counts as written once it holds something in the field its kind uses. */
function hasContent(def: KitSlotDef, row: KitItemRow | undefined): boolean {
  if (!row) return false
  if (def.kind === 'image') return !!row.image_url
  if (def.kind === 'link') return !!row.link_url
  return !!row.body && row.body.trim().length > 0
}

/** Every slot of the kit, in template order, merged with what has been written. Unknown slots are dropped. */
export function kitView(programName: string, rows: readonly KitItemRow[]): { key: string; label: string; slots: KitSlotView[] }[] {
  const bySlot = new Map(rows.map((r) => [r.slot, r]))
  return PROGRAM_KIT.map((g) => ({
    key: g.key,
    label: g.label,
    slots: g.slots.map((def) => {
      const row = bySlot.get(def.key)
      const written = hasContent(def, row)
      return {
        ...def,
        status: written ? (row?.status === 'ready' ? 'ready' : 'draft') : 'filler',
        body: row?.body ?? '',
        imageUrl: row?.image_url ?? null,
        linkUrl: row?.link_url ?? null,
        fillerText: fillerFor(def, programName),
        updatedAt: row?.updated_at ?? null,
      }
    }),
  }))
}

/** How much of the kit is done: ready slots, written slots (draft or ready), and the total. */
export function kitProgress(rows: readonly KitItemRow[]): { ready: number; written: number; total: number } {
  const bySlot = new Map(rows.map((r) => [r.slot, r]))
  let ready = 0
  let written = 0
  for (const def of KIT_SLOTS) {
    const row = bySlot.get(def.key)
    if (!hasContent(def, row)) continue
    written += 1
    if (row?.status === 'ready') ready += 1
  }
  return { ready, written, total: KIT_SLOTS.length }
}
