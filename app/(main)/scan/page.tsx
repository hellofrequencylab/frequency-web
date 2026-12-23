// The in-app QR scanner (ADR-235): one camera surface that resolves ANY
// Frequency code — event check-in codes (/q → RSVP + checkInEvent), Ghost Node
// and partner plaques (/n → claim), member connect codes (/people). The
// scanner only navigates; the destinations own every flow and payout.

import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { Scanner } from '@/components/scan/scanner'
import { ScreenLayer } from '@/components/scan/screen-layer'
import { DoorQueue } from '@/components/events/door-queue'

export const metadata: Metadata = {
  title: 'Scan',
  description: 'Scan any Frequency code: check in, capture a node, meet a member.',
}

export default async function ScanPage({
  searchParams,
}: {
  searchParams: Promise<{ hint?: string }>
}) {
  const profileId = await getMyProfileId()
  if (!profileId) redirect('/sign-in')
  const { hint } = await searchParams
  // A door helper whose access ended cannot open the event's scanner again, so scans still waiting on this
  // phone send from here. Nothing shows when there are none.
  return (
    <ScreenLayer title="Scan a code">
      <Scanner hint={hint} />
      <div className="fixed inset-x-0 top-20 z-50 mx-auto w-full max-w-md px-5">
        <DoorQueue />
      </div>
    </ScreenLayer>
  )
}
