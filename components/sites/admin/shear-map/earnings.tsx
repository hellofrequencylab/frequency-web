'use client'

import { Input } from '@/components/ui/field'
import { useId, useRef, useState } from 'react'
import { dollars, useBusinessBudget } from '../../shear-budget'
import styles from '../../shear-practice.module.css'

// Rendered by the authorized overview. Rates arrive with that server response only.
export function Earnings({ share, discount }: { share: number; discount: number }) {
  const id = useId()
  const dialog = useRef<HTMLDialogElement>(null)
  const [count, setCount] = useState('6')
  const { controls, annual, bill } = useBusinessBudget()
  const people = Number(count)
  const valid = Number.isInteger(people) && people >= 1 && people <= 10000
  const total = bill * people
  const earned = total * share / 100
  const cost = bill * (100 - discount) / 100
  const unit = annual ? 'year' : 'month'

  return (
    <>
      <button type="button" className={styles.trigger} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>Partner earnings</button>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={id}>
        <form method="dialog"><button className={styles.reset} type="submit">Close</button></form>
        <p className={styles.kicker}>Shear Karma · Estimate</p>
        <h2 id={id}>Partner earnings</h2>
        <p>Frequency bills and supports each business. Only eligible software payments count. Exclude dues, rentals and setup fees.</p>
        <label className={styles.count}>Practitioners
          <Input type="number" value={count} onChange={e => setCount(e.target.value)} min={1} max={10000} step={1} required aria-invalid={!valid} />
        </label>
        {controls}
        <div aria-live="polite" aria-atomic="true">
          {valid ? <>
            <p>{people} × {dollars(bill)} per {unit} · {share}% share</p>
            <p className={styles.amount}>{dollars(earned, 2)} <span>/ {unit}</span></p>
            <p>{annual ? dollars(earned / 12, 2) + ' per service month on average.' : dollars(earned * 12, 2) + ' across 12 paid months.'}</p>
          </> : <p>Enter a whole number from 1 to 10,000.</p>}
        </div>
        <p className={styles.note}>First year only. Assumes full collection. Discounts and refunds reduce the estimate.</p>
        {valid && <details className={styles.details}>
          <summary>Bill clients directly instead</summary>
          <p>The {discount}% wholesale discount replaces the launch share. Shear Karma handles billing and first-line support.</p>
          <p>{dollars(cost, 2)} per license · {dollars(cost * people, 2)} total per {unit}.</p>
          <p>At list, {dollars(total - cost * people, 2)} remains before payment fees and support costs.</p>
        </details>}
      </dialog>
    </>
  )
}
