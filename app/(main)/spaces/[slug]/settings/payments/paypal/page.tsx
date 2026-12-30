import Link from 'next/link'
import { notFound } from 'next/navigation'
import { FocusTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { finishPayPalConnect } from '@/lib/commerce/providers/paypal-connect-actions'

// BACK FROM PAYPAL (LIVE-4991). PayPal's seller onboarding returns the owner here with
// merchantIdInPayPal. finishPayPalConnect re-proves the caller's authority and asks PayPal itself
// whether that account belongs to this Space and can take payments; the query string alone connects
// nothing. One sentence and one way back to Get paid. No em dashes (CONTENT-VOICE §10).

export const metadata = { title: 'Connect PayPal' }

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
  if (!merchantId) notFound()
  const result = await finishPayPalConnect(slug, merchantId)
  return (
    <FocusTemplate width="narrow" title={result.ok ? 'PayPal is connected' : 'PayPal is not connected yet'}>
      <p className="text-body text-muted">{result.message}</p>
      <Link href={`/spaces/${encodeURIComponent(slug)}/settings/payments`} className={buttonClasses('primary', 'md', 'mt-6')}>
        Back to Get paid
      </Link>
    </FocusTemplate>
  )
}
