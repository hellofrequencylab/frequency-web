import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { getMyProfileId } from '@/lib/auth'
import { CaptureShell } from '@/components/crm/leads/capture-shell'
import { readOfferAsk } from '@/lib/qr/offer-ask'
import { offerConsentWording, offerOnwardPath } from '@/lib/qr/offer-ask-copy'
import { OfferAnswerForm } from './offer-answer-form'

export const metadata: Metadata = { title: 'Your offer', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

/** Where a scan of an offer code stops once to ask about email. Opening it saves nothing, and the offer opens
 *  whatever the answer (lib/qr/offer-ask.ts says why). */
export default async function OfferAskPage({ params, searchParams }: {
  params: Promise<{ slug: string }>
  searchParams: Promise<{ m?: string | string[] }>
}) {
  const { slug } = await params
  const medium = (await searchParams).m === 'nfc' ? 'nfc' : 'qr'
  const onward = offerOnwardPath(slug, medium)
  const ask = await readOfferAsk(slug, await getMyProfileId())
  if (!ask) redirect(onward)
  return (
    <CaptureShell
      eyebrow={ask.spaceName}
      title="Your offer is ready."
      description={ask.signedIn
        ? 'Open it now. If you want to hear from them too, tick the box first.'
        : 'Open it now. Leave your email if you want them to know you came by.'}
    >
      <OfferAnswerForm slug={slug} medium={medium} onward={onward} signedIn={ask.signedIn} consentLabel={offerConsentWording(ask.spaceName)} />
    </CaptureShell>
  )
}
