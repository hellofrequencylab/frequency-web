import type { Metadata } from 'next'
import Link from 'next/link'
import { FocusTemplate } from '@/components/templates'
import { Button } from '@/components/ui/button'
import { SITE_URL } from '@/lib/site'
import { renderQrSvg } from '@/lib/qr/render'
import { doorVerdict, ticketPassPath } from '@/lib/events/ticket-pass'
import { loadTicketPass } from '@/lib/events/ticket-pass-store'
import { eventInstant, formatEventWhen, resolveZone } from '@/lib/time/zone'
import { buildGoogleTicketSaveUrl } from '@/lib/wallet/google'

// THE TICKET (LIVE-4170). One seat's pass: the event, the holder's name, how many it admits, and the QR
// the host scans at the door (app/(main)/scan/door/[slug]). Reached from "Show my ticket" on the event
// page and on a guest's spot page. The token in the URL is the whole key (lib/events/ticket-pass.ts):
// an HMAC over one seat, so a wrong or edited token reads as not active, and the page never says why.
//
// THE GET ONLY READS. Showing a ticket never checks anyone in; only the host's scanner does that.
// Nothing here names the venue, the host or another guest, so a hidden-address event has nothing to
// leak (ADR-825). Never indexed: the URL carries a capability.

export const dynamic = 'force-dynamic'

export const metadata: Metadata = {
  title: 'Your ticket',
  robots: { index: false, follow: false },
}

const money = (cents: number) => `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`

export default async function TicketPage({ params }: { params: Promise<{ slug: string; token: string }> }) {
  const { slug, token } = await params
  const eventHref = `/events/${encodeURIComponent(slug)}`
  const pass = await loadTicketPass(token)

  if (!pass || pass.event.slug !== slug) {
    return (
      <FocusTemplate
        eyebrow="Your ticket"
        title="This ticket is not active"
        description="The link may be incomplete. Open the newest email about this event, or the event page, to find your ticket."
      >
        <Button asChild variant="secondary">
          <Link href={eventHref}>View event</Link>
        </Button>
      </FocusTemplate>
    )
  }

  const verdict = doorVerdict(pass.seat, pass.event.doorPriceCents)
  const who = pass.seat.admits > 1 ? `${pass.holderName} + ${pass.seat.admits - 1}` : pass.holderName
  const when = formatEventWhen(pass.event.startsAt, resolveZone(pass.event.timeZone))
  // The QR carries the ticket's own URL: a guest's camera opens this page, the host's scanner reads it.
  const ticketUrl = `${SITE_URL}${ticketPassPath(pass.event.slug, pass.token)}`
  const svg = await renderQrSvg(ticketUrl, 320)
  const live = verdict.kind === 'admit' || verdict.kind === 'owes' || verdict.kind === 'already_in'
  // ADD TO GOOGLE WALLET (LIVE-4172): null until the GOOGLE_WALLET_* settings exist, so the button only
  // appears once Wallet is set up. The pass carries the same QR as this page.
  const zone = resolveZone(pass.event.timeZone)
  const googleWalletUrl =
    live && !pass.event.isCancelled
      ? buildGoogleTicketSaveUrl({
          seatKey: pass.token.split('.')[0],
          eventId: pass.event.id,
          eventTitle: pass.event.title,
          startsAt: eventInstant(pass.event.startsAt, zone),
          endsAt: eventInstant(pass.event.endsAt, zone),
          holderName: pass.holderName,
          url: ticketUrl,
        })
      : null

  const stateLine =
    pass.event.isCancelled
      ? 'This event was cancelled.'
      : verdict.kind === 'already_in'
        ? 'You are checked in. Enjoy.'
        : verdict.kind === 'owes'
          ? `Show this at the door. The door price is ${money(verdict.cents)}.`
          : verdict.kind === 'pending'
            ? 'The host has not approved your spot yet. This ticket works once they do.'
            : verdict.kind === 'waitlist'
              ? 'You are on the waitlist. This ticket works if a spot opens.'
              : verdict.kind === 'not_valid'
                ? 'This ticket was cancelled or refunded.'
                : 'Show this at the door.'

  return (
    <FocusTemplate
      eyebrow="Your ticket"
      title={pass.event.title}
      description={
        <>
          <span className="block font-medium text-text">{when}</span>
          <span className="block">{stateLine}</span>
        </>
      }
      back={{ href: eventHref, label: 'Event' }}
    >
      <div className="mx-auto max-w-sm space-y-4 rounded-card border border-border bg-surface p-5 text-center">
        <p className="text-body font-bold text-text">{who}</p>
        {live && !pass.event.isCancelled ? (
          // KEEP bg-white: a QR reader needs a true-white quiet zone behind the modules, so this fill is a scanner requirement rather than a themed surface.
          <div
            className="mx-auto aspect-square w-full max-w-70 rounded-control bg-white p-3 [&>svg]:h-full [&>svg]:w-full"
            dangerouslySetInnerHTML={{ __html: svg }}
          />
        ) : null}
        {googleWalletUrl && (
          <Button asChild variant="secondary" className="w-full">
            <a href={googleWalletUrl} target="_blank" rel="noopener noreferrer">
              Add to Google Wallet
            </a>
          </Button>
        )}
        <p className="text-meta text-muted">Turn your screen brightness up at the door.</p>
      </div>
    </FocusTemplate>
  )
}
