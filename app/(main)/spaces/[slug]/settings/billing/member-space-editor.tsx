'use client'

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Button } from '@/components/ui/button'
import { setCollectiveMemberSpace, setCollectiveExtraSpaces } from '@/lib/collective/member-spaces-actions'
import type { ExtraSpaceQuote } from '@/lib/collective/extra-space-billing'
import type { MemberSpaceManagement } from '@/lib/collective/member-spaces-store'

export function MemberSpaceEditor({ parentId, management, quote = null }: { parentId: string; management: MemberSpaceManagement; quote?: ExtraSpaceQuote | null }) {
  const router = useRouter()
  const [selected, setSelected] = useState('')
  const [error, setError] = useState('')
  const [extra, setExtra] = useState(quote?.quantity ?? 0)
  const [saved, setSaved] = useState<number | null>(null)
  const [pending, startTransition] = useTransition()
  function change(childId: string, attach: boolean) {
    setError('')
    startTransition(async () => {
      try {
        const result = await setCollectiveMemberSpace(parentId, childId, attach)
        if ('error' in result) setError(result.error)
        else { setSelected(''); router.refresh() }
      } catch { setError(`Could not update this ${one}. Try again.`) }
    })
  }
  function saveExtraSpaces() {
    if (!quote) return
    setError('')
    startTransition(async () => {
      try {
        const result = await setCollectiveExtraSpaces(parentId, extra, quote.priceId, quote.unitCents)
        if ('error' in result) setError(result.error)
        else { setSaved(extra); router.refresh() }
      } catch { setError(`Could not update extra ${many}. Refresh before trying again.`) }
    })
  }
  // A Network's children are its locations (SCAN-960; called chapters until ADR-2041); a Collective's stay member Spaces.
  const net = management.network
  const one = net ? 'location' : 'member Space'
  const many = net ? 'locations' : 'Spaces'
  const group = net ? 'Network' : 'Collective'
  // The self-serve ceiling (SCAN-1008): a Network sells locations up to NETWORK_PLAN.maxChapters, then quotes.
  const atMax = !!quote && quote.maxQuantity !== null && extra >= quote.maxQuantity
  const money = (cents: number) => (cents / 100).toLocaleString('en-US', { style: 'currency', currency: 'USD' })
  return (
    <section className="rounded-card border border-border bg-surface px-5 py-4 space-y-4">
      <h2 className="text-body-lg font-bold text-text">{net ? 'Locations' : 'Member Spaces'}</h2>
      <p className="text-body-sm text-muted">{management.members.length} of {management.capacity} {net ? 'locations' : 'Spaces'} attached. Each {one} keeps its own content and gets Business tools while your {group} is active.</p>
      {management.members.length === 0 && <p className="text-body-sm text-muted">Attach a Space you own to bring it into your {group}{net ? ' as a location' : ''}.{management.active && management.candidates.length === 0 && <> <Link href="/spaces/new" className="text-primary hover:underline">Start another Space</Link>, then come back here to attach it.</>}</p>}
      <ul className="space-y-3">
        {management.members.map(space => (
          <li key={space.id} className="flex items-center justify-between gap-4">
            <a href={`/spaces/${space.slug}`} className="text-body-sm text-primary hover:underline">{space.name}</a>
            <Button size="sm" variant="secondary" disabled={pending} onClick={() => change(space.id, false)} aria-label={`Detach ${space.name}`}>Detach</Button>
          </li>
        ))}
      </ul>
      <p className="text-meta text-muted">Detaching restores the Space&apos;s own plan. Its content stays in place.{net ? '' : ' Reducing your extra Spaces never removes an attached Space.'}</p>
      {management.candidates.length > 0 && (
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-body-sm text-text" htmlFor="collective-member-space">Choose one of your Spaces
            <Select id="collective-member-space" value={selected} onChange={e => setSelected(e.target.value)} disabled={pending} className="mt-1">
              <option value="">Choose a Space</option>
              {management.candidates.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}
            </Select>
          </label>
          <Button disabled={pending || !selected || management.members.length >= management.capacity} onClick={() => change(selected, true)}>{net ? 'Add location' : 'Attach Space'}</Button>
        </div>
      )}
      {management.active && quote && (
        <div className="space-y-3 border-t border-border pt-4">
          <label htmlFor="collective-extra-spaces" className="text-body-sm text-text">Extra {many} beyond the {quote.included} included</label>
          <Input id="collective-extra-spaces" type="number" min={quote.minQuantity} max={quote.maxQuantity ?? undefined} step={1} value={extra} disabled={pending}
            onChange={e => setExtra(Number(e.target.value))} />
          <p className="text-meta text-muted">{extra} extra {many} x {money(quote.unitCents)} = {money(quote.unitCents * extra)} per {quote.interval === 'year' ? 'year' : 'month'}. Changes are prorated on your next invoice.</p>
          {quote.minQuantity > 0 && <p className="text-meta text-muted">Detach {net ? 'locations' : 'member Spaces'} before reducing below {quote.minQuantity} extra {many}.</p>}
          {quote.maxQuantity !== null && <p className="text-meta text-muted">Up to {quote.included + quote.maxQuantity} locations in all. Past that we write you a quote.</p>}
          <Button disabled={pending || !Number.isSafeInteger(extra) || extra < quote.minQuantity || (quote.maxQuantity !== null && extra > quote.maxQuantity) || extra === (saved ?? quote.quantity)} onClick={saveExtraSpaces}>{net ? 'Save extra locations' : 'Save extra Spaces'}</Button>
          {saved !== null && <p role="status" className="text-meta text-muted">Extra {many} updated. Your invoice reflects the prorated change.</p>}
        </div>
      )}
      {management.active && !quote && <p className="text-body-sm text-muted">Extra-{net ? 'location' : 'Space'} billing is available once your paid {group} subscription and its prices are ready.</p>}
      {management.active && management.members.length >= management.capacity && <p className="text-body-sm text-muted">{net ? (atMax ? `Your Network has all ${management.capacity} locations it can hold. Talk to us about more.` : `Your Network has all ${management.capacity} locations it pays for. Add extra locations above before attaching one.`) : 'Your Collective is full. Add another Space to your plan before attaching one.'}</p>}
      {!management.active && <p className="text-body-sm text-muted">Your {group} is inactive. {net ? 'Locations' : 'Member Spaces'} now use their own plans, and you can still detach them.</p>}
      {error && <p role="alert" className="text-body-sm text-text">{error}</p>}
    </section>
  )
}
