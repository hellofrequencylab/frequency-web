import Link from 'next/link'
import { MemberHead } from '@/components/frequency/members/shared/member-head'
import { MembersBody } from '@/components/frequency/members/shared/members-body'
import { formatDateMedium } from '@/lib/format-date'
import { salesPage } from '@/lib/commerce/orders-view'
import { readMyGifts } from '@/lib/commerce/space-sales'
import { formatCentsFixed } from '@/lib/commerce/types'

function historyHref(page: number) {
  return `/orders?view=giving&page=${page}`
}

export async function MyGifts({ profileId, page }: { profileId: string; page?: string }) {
  const current = salesPage(page)
  const gifts = await readMyGifts(profileId, current)
  return (
    <MembersBody className="fqm-market mk-history">
      <MemberHead kicker="Giving" title="My donations" meta="Gifts made while signed in. Guest gifts stay separate." />
      <Link className="btn txt" href="/orders">Back to orders</Link>
      {!gifts ? (
        <p role="alert">We could not load your donations. <Link className="underline" href={historyHref(current)}>Try again</Link></p>
      ) : (
        <section aria-label="Donation history" className="mk-orders">
          {!gifts.rows.length && <p role="status">{current === 1 ? 'No donations for this account yet.' : 'No older donations.'}</p>}
          {gifts.rows.map(gift => (
            <article key={gift.id} className="mk-order">
              <div className="mk-order-h">
                <div className="mk-order-hd">
                  <h2 className="mk-order-t break-words">{gift.name}</h2>
                  <p className="mk-order-m">{formatDateMedium(new Date(gift.date))} · {formatCentsFixed(gift.amount, gift.currency)}</p>
                </div>
                <span className={gift.refunded || gift.onHold ? 'mk-pill muted' : 'mk-pill accent'}>{gift.refunded ? 'Refunded' : gift.onHold ? 'On hold' : 'Paid'}</span>
              </div>
              <details className="mk-order-m">
                <summary className="cursor-pointer py-2 underline">Donation ID</summary>
                <span className="block select-all break-all">{gift.id}</span>
              </details>
              {gift.onHold && <p>Your bank is reviewing this payment. The gift is on hold until the bank decides.</p>}
              {!gift.refunded && !gift.onHold && gift.receipt === 'queued' && <p>Receipt queued for email.</p>}
              {!gift.refunded && !gift.onHold && (gift.receipt === 'failed' || gift.receipt === 'pending') && (
                <p>Your gift was received. If the receipt is missing, share the donation ID with the Space.</p>
              )}
            </article>
          ))}
        </section>
      )}
      <nav className="flex flex-wrap gap-3" aria-label="Donation pages">
        {current > 1 && <Link className="btn" href={historyHref(current - 1)}>Newer gifts</Link>}
        {gifts?.more && <Link className="btn" href={historyHref(current + 1)}>Older gifts</Link>}
      </nav>
    </MembersBody>
  )
}
