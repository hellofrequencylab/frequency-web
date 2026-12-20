'use client'

import { Input } from '@/components/ui/field'
import { useState } from 'react'
import styles from './shear-practice.module.css'

export const dollars = (amount: number, digits = 0) => amount.toLocaleString('en-US', {
  style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits,
})

// One optional business account. Room rates and Collective dues never enter this estimate.
export function useBusinessBudget() {
  const [monthly, setMonthly] = useState(49)
  const [annual, setAnnual] = useState(false)
  const bill = monthly * (annual ? 10 : 1)
  const controls = (
    <>
      <div role="group" aria-label="Billing period" className={styles.options}>
        <button type="button" aria-pressed={!annual} onClick={() => setAnnual(false)}>Monthly</button>
        <button type="button" aria-pressed={annual} onClick={() => setAnnual(true)}>Annual</button>
      </div>
      <details className={styles.details}>
        <summary>Adjust capacity <span>{dollars(monthly)} / mo</span></summary>
        <label className={styles.slider}>Monthly software budget
          <Input variant="seamless" type="range" min={49} max={175} step={1} value={monthly}
            aria-valuetext={dollars(monthly) + ' per month'} onChange={e => setMonthly(e.currentTarget.valueAsNumber)} />
        </label>
        <div className={styles.ends}><span>$49</span><span>$175</span></div>
        <p>With a balanced mix, plan for {(5000 + (monthly - 49) * 200).toLocaleString('en-US')} contacts and {1 + Math.floor((monthly - 49) * 14 / 100)} bookable {(monthly < 57) ? 'provider or room' : 'providers or rooms'}.</p>
        <p>{monthly >= 149 ? 'Frequency Collective adds shared calendars and cross-listing.' : 'Start with the basics and add capacity as you grow.'}</p>
        <button className={styles.reset} type="button" onClick={() => setMonthly(49)}>Back to $49</button>
      </details>
    </>
  )
  return { controls, monthly, annual, bill }
}

export function PracticeBudget() {
  const { controls, monthly, annual, bill } = useBusinessBudget()
  return (
    <div className={styles.box}>
      <p className={styles.kicker}>Optional software · Estimate</p>
      <div aria-live="polite" aria-atomic="true">
        <p className={styles.amount}>{dollars(bill)} <span>/ {annual ? 'year' : 'month'}</span></p>
        <p>{annual ? dollars(bill / 12, 2) + ' a month on average, paid upfront.' : dollars(monthly * 10) + ' if you pay for the year upfront.'}</p>
      </div>
      {controls}
      <p className={styles.note}>This is separate from your practitioner dues and room rentals. Confirm your price with us before signing up.</p>
    </div>
  )
}
