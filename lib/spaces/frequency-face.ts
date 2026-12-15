// THE FREQUENCY SPACE AND THE ADMIN CONSOLE ARE ONE ENTITY, SEEN FROM TWO ANGLES (owner 2026-12-15: "make the
// Frequency space synonymous with Frequency admin ... as if they were the same entity from different angles";
// decision card "One console, linked"). Two Space rows stay:
//   - the FACE, `hq`: the branded public Frequency Space (page, bookings, services, FAQs, events).
//   - the BACK OFFICE, the hidden root Space (`type = 'root'`): CRM contacts, deals, Projects, to-dos,
//     sequences and campaigns (getRootSpaceId / getRootSpaceSlug), never guest-facing.
// For platform staff the face's console IS the admin console: its pages draw in the admin frame under a
// "Frequency Space" row, and its work pages (Today, Projects, To-dos) open the back office's, so
// there is one Projects list and one pool of to-dos. Who can do what stays the staff role (web_role and the
// staff capability grid); nothing here grants access. PURE: no IO, so the console builders and tests share it.

/** The branded public Frequency Space's handle (the same Space lib/courses/tracks.ts names HOUSE_SPACE_SLUG and
 *  lib/events/creator-call.ts books walkthroughs on). */
export const FREQUENCY_FACE_SLUG = 'hq'

/** The face's console pages that are the back office's work: they open the root Space's own page instead,
 *  so the face never keeps a second Projects list or to-do pool. Today is the admin console's. The face keeps
 *  its own Calendar: its walkthrough bookings, availability and Google Calendar connection are the face's. */
const WORK_PAGES = new Set(['plans', 'todos', 'today'])

/** Whether a Space handle is the Frequency face. */
export function isFrequencyFace(slug: string | null | undefined): boolean {
  return (slug ?? '').toLowerCase() === FREQUENCY_FACE_SLUG
}

/** Where a face work page goes instead, keeping the rest of its path and its query; null for every other
 *  page (the face's own settings, its public page) and when the root Space's handle is unknown. PURE. */
export function frequencyWorkRedirect(pathname: string, search: string, rootSlug: string | null): string | null {
  const m = /^\/spaces\/([^/]+)\/settings\/([^/?#]+)(\/[^?#]*)?$/.exec(pathname)
  if (!m || !isFrequencyFace(decodeURIComponent(m[1])) || !WORK_PAGES.has(m[2])) return null
  const query = search && search !== '?' ? (search.startsWith('?') ? search : `?${search}`) : ''
  if (m[2] === 'today') return `/admin/today${query}`
  if (!rootSlug) return null
  return `/spaces/${encodeURIComponent(rootSlug)}/settings/${m[2]}${m[3] ?? ''}${query}`
}
