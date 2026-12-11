// THE EVENT BUILDER COVERS (LIVE-3482): the photos a visitor can put on the poster of an event or a weekly series
// before they have an account to upload one. They are the starter-Circle photos the site already serves; the finish
// copies the picked one into the event's own storage, so a later edit or delete never touches a shared file.
// PURE and client-safe.

interface EventCover {
  id: string
  label: string
}

const EVENT_COVERS: readonly EventCover[] = [
  { id: 'the-table', label: 'Dinner' },
  { id: 'still', label: 'Sit together' },
  { id: 'sound', label: 'Music' },
  { id: 'the-trailhead', label: 'Hike' },
  { id: 'run-club', label: 'Run' },
  { id: 'pickup', label: 'Roll out' },
  { id: 'the-deep-end', label: 'Fire pit' },
  { id: 'the-reading-room', label: 'Book club' },
  { id: 'the-writers-room', label: 'Writing' },
  { id: 'the-makers', label: 'Making' },
  { id: 'compound', label: 'Workshop' },
  { id: 'game-night', label: 'Game night' },
]

/** The cover an event posts with when nobody picks one, so no builder event goes live as a blank card. */
export const DEFAULT_EVENT_COVER = 'the-table'

/** The site path of a cover's photo, or null when the id is not one of the covers. */
export function eventCoverSrc(id: string | null | undefined): string | null {
  return id && EVENT_COVERS.some((c) => c.id === id) ? `/images/starter-circles/${id}.jpg` : null
}

/** The covers as the builder's photo-tile choice (value, label, image). */
export const EVENT_COVER_OPTIONS: readonly { value: string; label: string; image: string }[] = EVENT_COVERS.map((c) => ({
  value: c.id,
  label: c.label,
  image: `/images/starter-circles/${c.id}.jpg`,
}))

/** Words in an event's title that pick its stand-in photo, first match wins (LIVE-3513). */
const COVER_WORDS: readonly [RegExp, string][] = [
  [/sound|music|song|drum|kirtan|choir|dj\b|dance|ecstatic/i, 'sound'],
  [/hike|walk|trail|beach|outdoor|nature|garden/i, 'the-trailhead'],
  [/run\b|running|5k|jog/i, 'run-club'],
  [/book|read/i, 'the-reading-room'],
  [/writ|journal|poet/i, 'the-writers-room'],
  [/meditat|breath|yoga|still|circle|prayer|reiki|heal/i, 'still'],
  [/game|trivia|play/i, 'game-night'],
  [/craft|make|maker|art\b|paint|pottery|creative/i, 'the-makers'],
  [/workshop|class|course|business|founder|network/i, 'compound'],
  [/fire|bonfire|campfire/i, 'the-deep-end'],
  [/skate|surf|bike|ride|roll/i, 'pickup'],
]

/** The photo an event card shows when the event has none of its own (LIVE-3513): one of the builder covers, picked
 *  by a word in the title, else the default. A card with no picture drew a large empty grey box on a phone. */
export function eventCoverFallback(title: string | null | undefined): string {
  const t = title ?? ''
  const hit = COVER_WORDS.find(([re]) => re.test(t))
  return `/images/starter-circles/${hit ? hit[1] : DEFAULT_EVENT_COVER}.jpg`
}
