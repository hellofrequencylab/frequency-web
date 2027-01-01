import { betaOverAt, pacificDay } from '@/lib/core/launch-dates'

export type GatheringStep = 'publish' | 'share' | 'day3' | 'welcome' | 'door' | 'again'
export type Gathering = { id: string; slug: string; starts_at: string; ends_at: string | null; published_at: string | null }
export interface GatheringProgress {
  step: GatheringStep
  published: boolean
  title: string
  body: string
  href: string
  action: string
}

export function creatorWindow(now: Date): boolean {
  return pacificDay(now) >= '2027-01-01' && !betaOverAt(now)
}

/** An owner checklist independent of the existing mail and general Space activation clocks. */
export function gatheringProgress(space: string, event: Gathering | null, hasSeat: boolean, now: Date): GatheringProgress | null {
  if (!creatorWindow(now)) return null
  const newEvent = '/events/new?space=' + encodeURIComponent(space)
  if (!event) return {
    step: 'publish', published: false, title: 'Publish your first gathering',
    body: 'Start with a date, a place and what people can expect when they arrive.',
    href: newEvent, action: 'Create an event',
  }
  const start = Date.parse(event.starts_at)
  const end = event.ends_at ? Date.parse(event.ends_at) : start + 2 * 60 * 60_000
  if (!event.slug || !Number.isFinite(start) || !Number.isFinite(end) || end < start) return null
  const href = '/events/' + encodeURIComponent(event.slug)
  if (now.getTime() >= end) return {
    step: 'again', published: true, title: 'Give people a date to come back',
    body: 'Start from this gathering. Check the new date and time before you publish.',
    href: newEvent + '&duplicate=' + encodeURIComponent(event.id), action: 'Plan the next gathering',
  }
  if (now.getTime() >= start - 60 * 60_000) return {
    step: 'door', published: true, title: 'Welcome people at the door',
    body: 'Check guests in as they arrive. Before they leave, share the next date.',
    href: href + '/manage?section=guests', action: 'Open the guest list',
  }
  if (hasSeat) return {
    step: 'welcome', published: true, title: 'You have a confirmed RSVP',
    body: 'Someone said yes. Check the guest list and make sure directions are easy to find.',
    href: href + '/manage?section=guests', action: 'See the guest list',
  }
  const aged = event.published_at && now.getTime() - Date.parse(event.published_at) >= 72 * 60 * 60_000
  return aged ? {
    step: 'day3', published: true, title: 'Give the invitation a quick check',
    body: 'Try the link on a phone. Is it clear where to go and how to RSVP? Share it with five regulars.',
    href, action: 'Open your invitation',
  } : {
    step: 'share', published: true, title: 'Your gathering is on the calendar',
    body: 'Open the event and share one link with the people you want in the room.',
    href, action: 'Open your event',
  }
}
