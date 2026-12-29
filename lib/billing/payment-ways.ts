// WAYS PEOPLE CAN PAY (LIVE-4987). Layer 1 of the payment strategy (owner 2026-12-29: "robust and
// super simple"): a Space owner sees, in plain words, every way a buyer can pay them today, plus the
// two layers still to come (PayPal and Venmo; Health line and Bitcoin) as one row each.
//
// Stripe decides which methods a connected account may take (capabilities on the Express account,
// switched on from the platform's connected-account defaults), so this READS them and never guesses:
// a method shows as on only when its capability is `active`. Pure core + one Stripe read.

import 'server-only'
import { cache } from 'react'
import { stripe } from './stripe'
import { log, briefError } from '@/lib/log'

/** A buyer-facing way to pay, named the way a buyer would say it. */
export interface PaymentWay {
  key: string
  label: string
  on: boolean
}

/** Stripe capability → the words a buyer knows. Order = what most buyers reach for first. */
export const STRIPE_WAYS: { key: string; label: string; capability: string | null }[] = [
  // Card covers Apple Pay and Google Pay: both ride on card_payments.
  { key: 'card', label: 'Card, Apple Pay and Google Pay', capability: 'card_payments' },
  { key: 'link', label: 'Link (saved card in one tap)', capability: 'link_payments' },
  { key: 'cashapp', label: 'Cash App Pay', capability: 'cashapp_payments' },
  { key: 'klarna', label: 'Klarna (pay later)', capability: 'klarna_payments' },
  { key: 'affirm', label: 'Affirm (pay over time)', capability: 'affirm_payments' },
  { key: 'ach', label: 'Bank transfer (ACH)', capability: 'us_bank_account_ach_payments' },
  { key: 'usdc', label: 'USDC stablecoin', capability: 'crypto_payments' },
]

/** PURE. The Stripe ways for one account's capabilities hash (null = no account yet: all off). */
export function paymentWaysFromCapabilities(caps: Record<string, string | undefined> | null): PaymentWay[] {
  return STRIPE_WAYS.map((w) => ({
    key: w.key,
    label: w.label,
    on: Boolean(caps && w.capability && caps[w.capability] === 'active'),
  }))
}

/** The capabilities of one connected account, read once per request. Null when there is no account,
 *  no Stripe key, or the read failed (logged): the page then shows every way as off rather than
 *  promising a method the account cannot take. */
export const loadAccountCapabilities = cache(
  async (accountId: string | null): Promise<Record<string, string> | null> => {
    if (!accountId || !stripe) return null
    try {
      const account = await stripe.accounts.retrieve(accountId)
      return (account.capabilities ?? null) as Record<string, string> | null
    } catch (err) {
      log.warn('[payment-ways] capabilities read failed', { accountId, err: briefError(err) })
      return null
    }
  },
)
