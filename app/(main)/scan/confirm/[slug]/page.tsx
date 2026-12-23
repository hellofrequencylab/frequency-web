import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { requireProfileId } from '@/lib/auth'
import { FocusTemplate } from '@/components/templates'
import { huntsToAskAbout, onwardPath, readScanAsk } from '@/lib/qr/scan-ask'
import { ConfirmButtons } from './confirm-buttons'

export const metadata: Metadata = { title: 'Confirm your scan', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/** Where a scan stops to ask before it records anything about a signed-in member. Opening this page
 *  records nothing. The /q resolver sends people here (lib/qr/scan-ask.ts says why). */
export default async function ConfirmScanPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ m?: string | string[] }>
}) {
  const profileId = await requireProfileId()
  const { slug } = await params
  const medium = (await searchParams).m === 'nfc' ? 'nfc' : null
  const onward = onwardPath(slug, medium)
  const ask = await readScanAsk(slug, profileId)
  if (!ask) redirect(onward)
  const hunts = ask.kind === 'hunt' ? ask.hunts : await huntsToAskAbout(ask.codeId, profileId)
  const named = hunts.join(' and ')
  return (
    <FocusTemplate width="narrow" divider={false} title={ask.kind === 'event' ? 'Check in to ' + ask.title + '?' : 'Count this stop?'}>
      <div className="space-y-6 text-center">
        <div className="space-y-2 text-body-sm text-muted [overflow-wrap:anywhere]">
          {ask.kind === 'event' && <p>This saves you a place if you do not have one, and lets the host see that you came.</p>}
          {named && <p>This saves that you scanned this code and counts it toward {named}.</p>}
          <p>Choose Not now to carry on without saving any of this.</p>
        </div>
        <ConfirmButtons slug={slug} medium={medium} yes={ask.kind === 'event' ? 'Check in' : 'Count it'} onward={onward} />
      </div>
    </FocusTemplate>
  )
}
