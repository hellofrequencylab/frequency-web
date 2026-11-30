import { SegmentedLinks } from '@/components/ui/segmented-control'
import { audienceHref, audienceLinks, type CalendarAudience, type CalendarHome } from '@/lib/calendar/audience'

// TEAM VIEW / PUBLIC VIEW (owner ruling 2026-10-29). Real links, so the row is a server component and
// the switch is a page load. Drawn for a Space's admins only; the callers decide that.
// On the Space's Calendar tab (`home="tab"`) the team side stays on the tab; it reads "Team view" in both.
export function CalendarAudienceToggle({
  slug,
  audience,
  home = 'console',
}: {
  slug: string
  audience: CalendarAudience
  home?: CalendarHome
}) {
  return (
    <SegmentedLinks
      label="Which calendar to look at"
      links={audienceLinks(slug, home)}
      activeHref={audienceHref(slug, audience, home)}
    />
  )
}
