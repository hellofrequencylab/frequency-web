// THE EVENT BUILDER COVERS (LIVE-3482): the photos a visitor can put on the poster of an event or a weekly series
// before they have an account to upload one. They are the starter-Circle photos the site already serves; the finish
// copies the picked one into the event's own storage, so a later edit or delete never touches a shared file.
// PURE and client-safe.

export interface EventCover {
  id: string
  label: string
}

export const EVENT_COVERS: readonly EventCover[] = [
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
