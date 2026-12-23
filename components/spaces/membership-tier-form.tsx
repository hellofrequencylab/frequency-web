'use client'

import { useEffect, useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { ArrowDown, ArrowUp, Check, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Label, Textarea } from '@/components/ui/field'
import { Checkbox } from '@/components/ui/checkbox'
import { Select } from '@/components/ui/select'
import { isError } from '@/lib/action-result'
import { setMembershipTiers } from '@/lib/spaces/memberships-actions'
import type { MembershipInterval, MembershipTier } from '@/lib/spaces/memberships'
import { IconButton } from '@/components/ui/icon-button'
import { UpgradeMoment, type UpgradeMomentSetup } from '@/components/pricing/upgrade-moment'
import { isPaymentsRefusal } from '@/lib/pricing/payments-copy'

// OWNER TIER EDITOR (client). The Business owner defines one or more membership tiers (name, price,
// interval, description, benefits, active), saved through the canEditProfile-gated setMembershipTiers
// action as a replace-set. The price is entered in whole/decimal dollars and converted to cents on
// the wire; benefits are one-per-line. The server re-validates + normalizes, so this form is
// convenience, not the gate.
//
// ONE ROW PER MEMBERSHIP (ADR-1374): the optional "Yearly price" field is the yearly alternative for
// THIS tier, so an owner who used to publish a monthly tier and a yearly twin now keeps one row and
// fills in both numbers. Blank means monthly only, which is what every existing tier is.
//
// HONESTY (CONTENT-VOICE skeptic test): the editor labels the price as what membership WILL cost,
// because v1 takes no payment. Plain labels, no narrated feelings, no em/en dashes (CONTENT-VOICE §10).

const INTERVALS: { value: MembershipInterval; label: string }[] = [
  { value: 'month', label: 'Per month' },
  { value: 'year', label: 'Per year' },
  { value: 'once', label: 'One time' },
]

/** A row in the editor (price as a dollar STRING for the input; benefits as one-per-line text). */
interface TierDraft {
  id?: string
  name: string
  price: string // dollars, e.g. "25" or "25.50"
  annualPrice: string // dollars; blank = this tier is monthly only (ADR-1374)
  interval: MembershipInterval
  description: string
  benefitsText: string // one benefit per line
  capacity: string // whole number; blank = unlimited (ADR-824)
  waitlist: boolean
  isActive: boolean
}

/** Dollars string to integer cents, or null if malformed / negative. Empty reads as 0 (free). */
function dollarsToCents(price: string): number | null {
  const trimmed = price.trim()
  if (!trimmed) return 0
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null
  const cents = Math.round(Number(trimmed) * 100)
  return Number.isFinite(cents) && cents >= 0 ? cents : null
}

/** Integer cents to a plain dollars string for the input (whole dollars drop the cents). */
function centsToDollars(cents: number): string {
  if (cents === 0) return ''
  const dollars = cents / 100
  return Number.isInteger(dollars) ? String(dollars) : dollars.toFixed(2)
}

/** Map saved tiers back to editable drafts (for the initial form state). */
function toDrafts(tiers: MembershipTier[]): TierDraft[] {
  return tiers.map((t) => ({
    id: t.id,
    name: t.name,
    price: centsToDollars(t.priceCents),
    annualPrice: t.annualPriceCents != null ? centsToDollars(t.annualPriceCents) : '',
    interval: t.interval,
    description: t.description ?? '',
    benefitsText: t.benefits.join('\n'),
    capacity: t.capacity != null ? String(t.capacity) : '',
    waitlist: t.waitlist,
    isActive: t.isActive,
  }))
}

function emptyDraft(): TierDraft {
  return {
    name: '',
    price: '',
    annualPrice: '',
    interval: 'month',
    description: '',
    benefitsText: '',
    capacity: '',
    waitlist: false,
    isActive: true,
  }
}

export function MembershipTierForm({
  spaceId,
  slug,
  initialTiers,
  upgrade,
  billingOn = false,
}: {
  spaceId: string
  slug: string
  initialTiers: MembershipTier[]
  /** Present when this Space cannot take payments (LIVE-753): a price on any tier opens the upgrade
   *  moment (LIVE-758). A free-to-join tier saves either way. */
  upgrade?: UpgradeMomentSetup
  /** Payments are live, so the price is what a member is charged as they join. */
  billingOn?: boolean
}) {
  const router = useRouter()
  const [rows, setRows] = useState<TierDraft[]>(() =>
    initialTiers.length > 0 ? toDrafts(initialTiers) : [emptyDraft()],
  )
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const [pending, startSave] = useTransition()
  // A price typed on any tier, or a save the payments gate just refused, opens the upgrade moment.
  const priced = rows.some((r) => (dollarsToCents(r.price) ?? 0) > 0 || (dollarsToCents(r.annualPrice) ?? 0) > 0)
  const showUpgrade = !!upgrade && (priced || isPaymentsRefusal(error))

  /** "Keep it free": clear every price, keep every name, description, benefit and setting. */
  function keepFree() {
    setRows((prev) => prev.map((r) => ({ ...r, price: '', annualPrice: '' })))
    setError(null)
    setSaved(false)
  }

  function update(index: number, patch: Partial<TierDraft>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)))
    setSaved(false)
  }

  function addRow() {
    setRows((prev) => [...prev, emptyDraft()])
    setSaved(false)
  }

  // "New plan" at the top of the page links to #new-plan. It opened the first plan someone already had, so
  // they were one keystroke from renaming it. It opens a blank one now, unless a blank one is waiting.
  const lastRow = useRef<HTMLDivElement>(null)
  useEffect(() => {
    function openBlank() {
      if (window.location.hash !== '#new-plan') return
      window.history.replaceState(window.history.state, '', window.location.pathname + window.location.search)
      setRows((prev) => (prev.length > 0 && !prev[prev.length - 1]!.name.trim() ? prev : [...prev, emptyDraft()]))
      setSaved(false)
      requestAnimationFrame(() => {
        lastRow.current?.scrollIntoView?.({ block: 'start' })
        lastRow.current?.querySelector('input')?.focus({ preventScroll: true })
      })
    }
    openBlank()
    window.addEventListener('hashchange', openBlank)
    return () => window.removeEventListener('hashchange', openBlank)
  }, [])

  function removeRow(index: number) {
    setRows((prev) => prev.filter((_, i) => i !== index))
    setSaved(false)
  }

  function move(index: number, dir: -1 | 1) {
    setRows((prev) => {
      const next = [...prev]
      const target = index + dir
      if (target < 0 || target >= next.length) return prev
      ;[next[index], next[target]] = [next[target]!, next[index]!]
      return next
    })
    setSaved(false)
  }

  function save() {
    setError(null)
    setSaved(false)

    // Convert + client-validate. The server is authoritative, but a clear inline message helps.
    const tiers: MembershipTier[] = []
    for (const r of rows) {
      const name = r.name.trim()
      if (!name) {
        setError('Give every tier a name.')
        return
      }
      const priceCents = dollarsToCents(r.price)
      if (priceCents == null) {
        setError('Use a price like 25 or 25.50 (or leave it blank for free).')
        return
      }
      // THE YEARLY PRICE (ADR-1374): optional, and blank is the normal answer. It is refused on a
      // free tier rather than dropped silently, because a tier with no monthly price has nothing to
      // charge yearly and the operator should be told that, not have their typing disappear.
      const annualCents = dollarsToCents(r.annualPrice)
      if (annualCents == null) {
        setError('Use a yearly price like 440 or 440.50 (or leave it blank for monthly only).')
        return
      }
      if (annualCents > 0 && priceCents === 0) {
        setError('A yearly price needs a monthly price too. Set the price, or clear the yearly one.')
        return
      }
      const benefits = r.benefitsText
        .split('\n')
        .map((b) => b.trim())
        .filter(Boolean)
      const capTrim = r.capacity.trim()
      if (capTrim && !/^\d+$/.test(capTrim)) {
        setError('Capacity is a whole number of spots (or blank for unlimited).')
        return
      }
      tiers.push({
        id: r.id,
        name,
        priceCents,
        annualPriceCents: annualCents > 0 ? annualCents : null,
        interval: r.interval,
        description: r.description.trim() || null,
        benefits,
        capacity: capTrim ? Number(capTrim) : null,
        waitlist: r.waitlist,
        sort: tiers.length,
        isActive: r.isActive,
      })
    }

    startSave(async () => {
      const result = await setMembershipTiers(spaceId, tiers)
      if (isError(result)) {
        setError(result.error)
        return
      }
      setSaved(true)
      router.refresh()
    })
  }

  return (
    <form
      className="space-y-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (!pending) save()
      }}
    >
      <div className="space-y-4">
        {rows.length === 0 && (
          <p className="rounded-card border border-dashed border-border px-3 py-4 text-center text-body-sm text-muted">
            No tiers yet. Add one to open membership.
          </p>
        )}
        {rows.map((r, i) => (
          <div
            key={i}
            ref={i === rows.length - 1 ? lastRow : undefined}
            className="scroll-mt-24 space-y-4 rounded-card border border-border bg-surface p-5 lift-1"
          >
            <div className="flex items-start justify-between gap-3">
              <span className="text-meta font-semibold text-subtle">Tier {i + 1}</span>
              <div className="flex items-center gap-1">
                <IconButton
                  variant="bordered"
                  label="Move tier up"
                  onClick={() => move(i, -1)}
                  disabled={i === 0}
                >
                  <ArrowUp className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton
                  variant="bordered"
                  label="Move tier down"
                  onClick={() => move(i, 1)}
                  disabled={i === rows.length - 1}
                >
                  <ArrowDown className="h-4 w-4" aria-hidden />
                </IconButton>
                <IconButton
                  variant="bordered"
                  tone="danger"
                  label="Remove this tier"
                  onClick={() => removeRow(i)}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </IconButton>
              </div>
            </div>

            <div>
              <Label htmlFor={`tier-name-${i}`} className="font-semibold">
                Name
              </Label>
              <Input
                id={`tier-name-${i}`}
                value={r.name}
                onChange={(e) => update(i, { name: e.target.value })}
                placeholder="Unlimited"
                maxLength={80}
                className="mt-1"
              />
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">Price</span>
                <span className="flex items-center gap-1.5">
                  <span className="text-body-sm text-muted">$</span>
                  <Input
                    inputMode="decimal"
                    value={r.price}
                    onChange={(e) => update(i, { price: e.target.value })}
                    placeholder="0"
                    className="w-28"
                  />
                </span>
              </label>
              {/* THE YEARLY OPTION (ADR-1374). One field, on the SAME row as the tier it belongs
                  to, because a yearly plan is this tier billed differently and never a second tier.
                  Blank is the default and means monthly only. */}
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">
                  Yearly price <span className="font-normal text-subtle">(optional)</span>
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="text-body-sm text-muted">$</span>
                  <Input
                    inputMode="decimal"
                    value={r.annualPrice}
                    onChange={(e) => update(i, { annualPrice: e.target.value })}
                    placeholder="Monthly only"
                    className="w-36"
                  />
                </span>
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">Interval</span>
                <Select
                  value={r.interval}
                  onChange={(e) => update(i, { interval: e.target.value as MembershipInterval })}
                >
                  {INTERVALS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </Select>
              </label>
              {/* A <div>, not a <label>: Checkbox brings its own wrapping label, and a label inside
                  a label is invalid. The heading stays as visual context. */}
              <div className="flex flex-col justify-end gap-1">
                <span className="text-meta font-medium text-muted">Active</span>
                <span className="flex h-[38px] items-center">
                  <Checkbox
                    checked={r.isActive}
                    onChange={(e) => update(i, { isActive: e.target.checked })}
                    label="Show to members"
                  />
                </span>
              </div>
            </div>

            <div>
              <Label htmlFor={`tier-desc-${i}`} className="font-semibold">
                Description (optional)
              </Label>
              <Textarea
                id={`tier-desc-${i}`}
                value={r.description}
                onChange={(e) => update(i, { description: e.target.value })}
                placeholder="What this tier includes, in a line or two."
                rows={2}
                maxLength={500}
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor={`tier-benefits-${i}`} className="font-semibold">
                Benefits (one per line)
              </Label>
              <Textarea
                id={`tier-benefits-${i}`}
                value={r.benefitsText}
                onChange={(e) => update(i, { benefitsText: e.target.value })}
                placeholder={'Unlimited classes\nMember events\nGuest passes'}
                rows={3}
                className="mt-1"
              />
              <p className="mt-1 text-meta text-subtle">
                Events this tier includes are set below under Event access and show on the join card
                automatically.
              </p>
            </div>

            <div className="flex flex-wrap gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-meta font-medium text-muted">
                  Capacity <span className="font-normal text-subtle">(blank = unlimited)</span>
                </span>
                <Input
                  inputMode="numeric"
                  value={r.capacity}
                  onChange={(e) => update(i, { capacity: e.target.value })}
                  placeholder="Unlimited"
                  className="w-32"
                />
              </label>
              <div className="flex flex-col justify-end gap-1">
                <span className="text-meta font-medium text-muted">When full</span>
                <span className="flex h-[38px] items-center">
                  <Checkbox
                    checked={r.waitlist}
                    onChange={(e) => update(i, { waitlist: e.target.checked })}
                    label="Take a waitlist"
                  />
                </span>
              </div>
            </div>
          </div>
        ))}

        <button
          type="button"
          onClick={addRow}
          className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-primary-strong transition-colors hover:text-primary"
        >
          <Plus className="h-4 w-4" aria-hidden /> Add a tier
        </button>
      </div>

      <p className="text-meta text-subtle">
        {billingOn
          ? 'Members pay this price as they join, and it renews until they cancel. A free tier takes no card.'
          : 'The price is what membership will cost. We do not take a payment when someone joins yet, so paid billing is coming later.'}{' '}
        Set a yearly price and members can pick monthly or yearly on that same tier. Leave it blank and
        the tier stays monthly only.
      </p>

      {showUpgrade && upgrade && (
        <UpgradeMoment
          surface="membership"
          target={upgrade.target}
          offer={upgrade.offer}
          onKeepFree={keepFree}
          onUpgraded={() => setError(null)}
        />
      )}

      {error && !(showUpgrade && isPaymentsRefusal(error)) && (
        <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3 pt-1">
        <Button type="submit" disabled={pending}>
          {pending ? (
            <>
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Saving
            </>
          ) : (
            <>
              <Check className="h-4 w-4" aria-hidden /> Save tiers
            </>
          )}
        </Button>
        {saved && !pending && (
          <span className="inline-flex items-center gap-1 text-body-sm font-medium text-success" role="status">
            <Check className="h-4 w-4" aria-hidden /> Saved
          </span>
        )}
        <Button
          type="button"
          variant="ghost"
          onClick={() => router.push(`/spaces/${slug}`)}
          disabled={pending}
        >
          View space
        </Button>
      </div>
    </form>
  )
}
