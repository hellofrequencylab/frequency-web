import type { Metadata } from 'next'
import Link from 'next/link'
import { FocusTemplate } from '@/components/templates'
import { buttonClasses } from '@/components/ui/button'
import { requireProfileId } from '@/lib/auth'
import { listBuyerDownloads } from '@/lib/commerce/purchase-library'
import { salesPage } from '@/lib/commerce/orders-view'
import { formatDateMedium } from '@/lib/format-date'
import { openPurchase } from './actions'
import { SavedEpisodes } from './saved-episodes'

export const metadata: Metadata = { title: 'Listen', robots: { index: false, follow: false } }
export const dynamic = 'force-dynamic'

export default async function Listen({ searchParams }: { searchParams: Promise<{ page?: string; unavailable?: string }> }) {
  const profile = await requireProfileId()
  const params = await searchParams
  const page = salesPage(params.page)
  const library = await listBuyerDownloads(profile, page)
  return (
    <FocusTemplate back={{ href: '/apps', label: 'My apps' }} eyebrow="Your apps" title="Listen" description="Pick up a saved episode or open a purchase from your library." width="wide">
      {params.unavailable === '1' && <p role="alert" className="mb-6">That link is no longer available. Check your order or contact the seller.</p>}
      <div className="space-y-8">
        <SavedEpisodes />
        <section id="purchases" aria-labelledby="downloads" className="space-y-3 border-t border-border pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="downloads" className="text-lead font-semibold">Digital purchases</h2>
            <Link className="text-body-sm font-semibold text-primary underline" href="/orders">View all orders</Link>
          </div>
          <p className="text-body-sm text-muted">Available downloads and links follow your account across devices. Check your receipt for older items and gift codes.</p>
          {!library ? (
            <p role="status">Purchases could not load. <Link className="underline" href="/apps/listen">Try again</Link></p>
          ) : !library.cards.length ? (
            <p className="text-body-sm">No downloads or links on this page.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2">
              {library.cards.map((item) => (
                <li key={item.id} className="flex min-w-0 flex-col items-start gap-2 rounded-card border border-border bg-surface p-5">
                  <span className="text-meta text-muted">{formatDateMedium(item.date)} · Order #{item.order}</span>
                  <h3 className="break-words font-semibold">{item.title}</h3>
                  {item.host ? (
                    <form className="mt-auto max-w-full space-y-2" action={openPurchase.bind(null, item.id, item.host)}>
                      <p className="break-all text-body-sm text-muted">{item.host}</p>
                      <button className={buttonClasses('primarySoft', 'sm')} type="submit">{item.mode === 'link' ? 'Open link' : 'Open download'}</button>
                    </form>
                  ) : <span className="text-body-sm text-muted">Unavailable. Check your receipt or contact the seller.</span>}
                </li>
              ))}
            </ul>
          )}
          {(page > 1 || library?.more) && (
            <nav aria-label="Digital purchase pages" className="flex items-center gap-3">
              {page > 1 && <Link className={buttonClasses('secondary', 'sm')} href={'/apps/listen?page=' + (page - 1) + '#purchases'}>Newer</Link>}
              <span>Page {page}</span>
              {library?.more && <Link className={buttonClasses('secondary', 'sm')} href={'/apps/listen?page=' + (page + 1) + '#purchases'}>Older</Link>}
            </nav>
          )}
        </section>
      </div>
    </FocusTemplate>
  )
}
