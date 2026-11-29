// WHO THE CALENDAR IS FOR (owner ruling 2026-10-29): the calendar is role based. A Space's admins get the
// Space's own calendar page with the sort functions on it, and the full manager one link away; everyone else gets the public calendar. An admin can look at the public one
// the way a visitor does and come back. Two addresses, one control, no state to keep: the suite lives at
// the console route, the public calendar at the Space's own Calendar tab, and each carries a link to the
// other that only an admin is ever shown.

export type CalendarAudience = 'team' | 'public'

/**
 * Where the team calendar is being drawn (owner 2026-11-29, "Public / Admin View on space"). On the
 * console the team side of the switch is the console itself, "Team view". On the Space's own Calendar
 * tab an admin gets the same team calendar right there, "Admin view", and the switch never leaves the tab.
 */
export type CalendarHome = 'console' | 'tab'

interface AudienceLink {
  href: string
  label: string
}

export function audienceHref(slug: string, audience: CalendarAudience, home: CalendarHome = 'console'): string {
  if (audience === 'public') return `/spaces/${slug}/calendar?as=public`
  return home === 'tab' ? `/spaces/${slug}/calendar` : `/spaces/${slug}/settings/calendar`
}

export function audienceLinks(slug: string, home: CalendarHome = 'console'): AudienceLink[] {
  return [
    { href: audienceHref(slug, 'team', home), label: home === 'tab' ? 'Admin view' : 'Team view' },
    { href: audienceHref(slug, 'public', home), label: 'Public view' },
  ]
}

/**
 * True when an admin asked for the public calendar. `?as=public` is the link; `?view=guest` is the old
 * Guest preview address, so an old bookmark or notification still lands on the public view.
 */
export function asksForPublicCalendar(query: { as?: string | string[]; view?: string | string[] }): boolean {
  const as = Array.isArray(query.as) ? query.as[0] : query.as
  const view = Array.isArray(query.view) ? query.view[0] : query.view
  return as === 'public' || view === 'guest'
}
