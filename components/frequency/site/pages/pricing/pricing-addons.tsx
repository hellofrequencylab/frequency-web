// THE ADD-ONS AND FEES (owner 2026-10-21): every extra a plan can be topped up with and every rule about what
// Frequency earns on a sale, listed plainly under the plan cards. Server Component. Every figure arrives
// from lib/pricing/pricing-addons.ts and the Offering model; there is no typed money in this file.
import Link from 'next/link'
import { addOnHref, addOnLabel } from '@/lib/pricing/addon-links'
import { PLAN_STORY } from '@/lib/pricing/plan-story'
import type { AddOnGroups, AddOnRow } from '@/lib/pricing/pricing-addons'
import type { Offering } from '@/lib/pricing/pricing-grid'
import { splitPrice } from './split-price'
import { OWN_AUDIENCE_BPS } from '@/lib/billing/pricing-keys'

/** What a seller pays on a sale to their own people, read from the fee module, never typed. */
const OWN_RATE = `${OWN_AUDIENCE_BPS / 100}%`

function AddOnCard({ row }: { row: AddOnRow }) {
  const { lead, amount, per } = splitPrice(row.price)
  const href = addOnHref(row.key)
  const label = addOnLabel(row.key)
  return (
    <li className="pa-card">
      <h4>{row.name}</h4>
      <p className="pa-price">
        {lead && <small>{lead}</small>}
        <b>{amount}</b>
        {per && <small>{per}</small>}
      </p>
      {row.unit && <p className="pa-unit">{row.unit}</p>}
      <p className="pa-detail">{row.detail}</p>
      <p className="pa-who">
        <span>Who</span>
        {row.who}
      </p>
      {href && label && (
        <p className="pa-cta">
          <Link href={href} className="btn btn-ghost">
            {label}
          </Link>
        </p>
      )}
    </li>
  )
}

/** What each plan pays Frequency on a customer Frequency introduced: the one finder's fee with its cap
 *  (ADR-1978), or 0% with its caveat on a plan that pays none. */
function feeText(findersFee: string | null): string {
  return findersFee
    ? `${findersFee}, on a customer Frequency introduces`
    : `0% on a customer Frequency introduces, ${PLAN_STORY.plusProcessing}`
}

export function PricingAddOns({ addOns, spaces, quiet = false }: { addOns: AddOnGroups; spaces: readonly Offering[]; quiet?: boolean }) {
  const fees = ['business', 'collective', 'network', 'nonprofit'].flatMap((id) => {
    const o = spaces.find((s) => s.id === id)
    return o && o.sells ? [{ id, label: o.label, fee: o.findersFee }] : []
  })
  return (
    <>
      <section className={quiet ? 'sec pb-sec is-quiet' : 'sec pb-sec'} id="addons" data-screen-label="04 Add-ons and fees">
        <div className="wrap">
          <div className="sh">
            <div className="label">
              <b>Need more?</b>One click down
            </div>
            <h2 className="h-l">Two add-ons, and fees, plainly.</h2>
            <p className="pb-note">{`Every paid plan already has every tool. The only add-ons are your own domain on Business and an extra partner Space on Collective. We only earn on a customer we introduce. Your own people are ${OWN_RATE} on every plan, ${PLAN_STORY.plusProcessing}.`}</p>
          </div>
          <details className="pb-compare">
            <summary className="btn btn-ghost fq-iri-rim">See add-ons and fees</summary>
            <h3 className="pa-h">Add to a plan</h3>
            <ul className="pa-grid">
              {addOns.paid.map((row) => (
                <AddOnCard key={row.key} row={row} />
              ))}
            </ul>
            <h3 className="pa-h">With Network</h3>
            <ul className="pa-grid">
              {addOns.network.map((row) => (
                <AddOnCard key={row.key} row={row} />
              ))}
            </ul>
            <h3 className="pa-h">Comes with the plan</h3>
            <ul className="pa-grid">
              {addOns.included.map((row) => (
                <AddOnCard key={row.key} row={row} />
              ))}
            </ul>
            <h3 className="pa-h" id="sales">
              What you pay on sales
            </h3>
            <p className="pb-note">{PLAN_STORY.rate}</p>
            <ul className="pa-fees">
              {fees.map((f) => (
                <li key={f.id}>
                  <b>{f.label}</b>
                  <span>{feeText(f.fee)}</span>
                </li>
              ))}
            </ul>
          </details>
        </div>
      </section>
    </>
  )
}
