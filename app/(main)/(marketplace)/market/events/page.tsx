import { listTicketedEventProjections } from '@/lib/commerce/ticket-projection'
import { FqEventsBody, inWindow, type EventsWhen } from '@/components/frequency/members/marketplace/events-body'

// The Marketplace's Events area (design_handoff_marketplace_redesign §3.3, Daniel 2026-12-07):
// ticketed events from Spaces, bought on /market/events/<slug>. Same listing rule as the Market's
// Tickets rail (listTicketedEventProjections). Noindexed and followed, like the other area indexes;
// the event pages under /events are the SEO surface.
export const metadata = {
  title: 'Events',
  description: 'Ticketed events from Spaces near you, bought right here.',
  robots: { index: false, follow: true },
}

export default async function MarketEventsPage({ searchParams }: { searchParams: Promise<{ when?: string }> }) {
  const sp = await searchParams
  const when: EventsWhen = sp.when === 'week' || sp.when === 'month' ? sp.when : null
  const events = (await listTicketedEventProjections({ limit: 60 })).filter((e) => inWindow(e.createdAt, when))
  return <FqEventsBody events={events} when={when} />
}
