import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { PayPalFinish } from '@/components/commerce/paypal-finish'

// BACK FROM PAYPAL (LIVE-4991, LIVE-4992). PayPal's seller onboarding returns the owner here with
// merchantIdInPayPal and our one-time state. Opening this page changes nothing: the owner presses Finish,
// a POST to finishPayPalConnect, which needs this browser's signed state cookie, re-proves the caller's
// authority, and asks PayPal itself whether the account belongs to this Space and can take payments. A
// stale or forwarded link connects nothing. No em dashes (CONTENT-VOICE §10).

export const metadata = { title: 'Connect PayPal', robots: { index: false, follow: false } }

export default async function PayPalReturnPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>
  searchParams: Promise<Record<string, string | string[] | undefined>>
}) {
  const { slug } = await params
  const q = await searchParams
  const merchantId = typeof q.merchantIdInPayPal === 'string' ? q.merchantIdInPayPal : ''
  const state = typeof q.state === 'string' ? q.state : ''
  if (!merchantId) notFound()
  const back = `/spaces/${encodeURIComponent(slug)}/settings/payments`
  return (
    <FocusTemplate width="narrow" title="Finish connecting PayPal">
      <p className="text-body text-muted">PayPal sent you back. Press Finish to link this PayPal account to your Space.</p>
      <PayPalFinish slug={slug} merchantId={merchantId} state={state} back={back} />
      <Link href={back} className={buttonClasses('ghost', 'sm', 'mt-4')}>
        Back to Get paid
      </Link>
    </FocusTemplate>
  )
}
