import type { Metadata } from '@/lib/page-editor/types'
import { readNewWorldLive } from '@/lib/sites/new-world-live'

export function hasShopProducts(metadata?: Metadata) {
  return !!readNewWorldLive(metadata?.space)?.products?.length
}

/** The authenticated editor links to Shop. Shop itself shows the owner the correct Stripe onboarding step. */
export function ShopSource({ metadata, href }: { metadata?: Metadata; href?: string }) {
  const state = metadata?.workshop
  return <div className="note">
    <p>{hasShopProducts(metadata) ? 'Photos, names and prices come from your Shop.' : 'When you publish products in your Shop, they replace the cards below.'}</p>
    {state === 'needs_setup' && <p>Customers can send inquiries. The owner can set up Stripe in Shop to accept online payments.</p>}
    {state === 'in_review' && <p>Stripe is reviewing the account. Customers can still send inquiries.</p>}
    {state === 'not_live' && <p>Online payments are off. Check Stripe setup in Shop. Customers can still send inquiries.</p>}
    {href && <a href={href} target="_blank" rel="noreferrer">{state === 'needs_setup' || state === 'not_live' ? 'Manage products and Stripe setup' : 'Manage products'}</a>}
  </div>
}
