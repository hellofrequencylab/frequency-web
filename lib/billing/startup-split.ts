// THE START-UP SPLIT, THE MONEY (LIVE-3870, owner 2026-12-15). MONEY CODE. Server-only.
//
// Each calendar month, what Frequency keeps from the payments that land in its Stripe account is split
// 50/50 between Daniel Tyack and Emily Rajcic until each has $5,000; the rest stays in the account. The
// rule is pure and lives in lib/billing/startup-split-core.ts. This file reads Stripe and moves money.
//
// STRIPE IS THE LEDGER. Nothing is stored here. Every transfer this makes carries metadata
// startup_split=1, the charge it pays from, the month and the payee, in transfer_group ssplit_<charge>.
// The ledger on /admin/money is rebuilt from Stripe every read: the rule's target per payment per payee,
// against what each payee holds from it (transfers less reversals). The difference is what is owed.
//
// WHO GETS PAID. A payee is paid only into the Stripe account on their own profile
// (profiles.stripe_account_id) once it can take transfers. Until Emily connects hers, her share is
// owed: it shows on the ledger, nothing is sent to anyone else, and the first pass after she connects
// pays every month she is owed.
//
// SWITCH. STARTUP_SPLIT_LIVE (envFlag) off: the ledger is computed and shown, nothing moves (a dry run).
// On: the reconcile-transfers cron brings every payment to its target, transfers up and reversals down.
// Turning it off again stops every move at once. Activation gate: docs/RUNBOOKS.md "Start-up split".

import 'server-only'
import type Stripe from 'stripe'
import { stripe } from '@/lib/billing/stripe'
import { createAdminClient } from '@/lib/supabase/admin'
import { envFlag } from '@/lib/env/string'
import { planPartnerMove } from '@/lib/billing/partner-split'
import { monthKey } from '@/lib/ops/money-core'
import { log, briefError } from '@/lib/log'
import { STARTUP_SPLIT, countedCents, heldCents, splitMonth, type ChargeFacts, type MonthSplit, type SplitPayee } from './startup-split-core'

function startupSplitLive(): boolean {
  return envFlag('STARTUP_SPLIT_LIVE')
}

const MAX_PAGES = 20

type Paged<T> = { data: T[]; has_more: boolean }

async function listAll<T extends { id: string }>(fetchPage: (after?: string) => Promise<Paged<T>>): Promise<T[]> {
  const out: T[] = []
  let after: string | undefined
  for (let page = 0; page < MAX_PAGES; page++) {
    const res = await fetchPage(after)
    out.push(...res.data)
    after = res.data[res.data.length - 1]?.id
    if (!res.has_more || !after) break
  }
  return out
}

interface SplitTransfer {
  id: string
  amount: number
  amount_reversed: number
  created: number
}

export type PayeeAccountState = 'ready' | 'not_connected' | 'not_ready'

interface PayeeLedger {
  key: string
  name: string
  paysOut: boolean
  account: PayeeAccountState
  /** Per month key: the share, what was paid, what is still owed (share less paid, never below 0). */
  months: Record<string, { shareCents: number; paidCents: number; owedCents: number }>
  owedCents: number
}

interface StartupSplitLedger {
  live: boolean
  startsAtMs: number
  capPerPayeeCents: number
  basis: typeof STARTUP_SPLIT.basis
  scope: typeof STARTUP_SPLIT.scope
  months: MonthSplit[]
  payees: PayeeLedger[]
  /** Paid so far per charge per payee, for the per-payment table. */
  paid: Record<string, Record<string, number>>
}

interface Read {
  charges: ChargeFacts[]
  /** charge id -> payee key -> transfers */
  transfers: Map<string, Map<string, SplitTransfer[]>>
  chargeSource: Map<string, { sourceable: boolean; currency: string }>
  accounts: Map<string, { accountId: string | null; state: PayeeAccountState }>
}

function chargeLabel(c: Stripe.Charge): string | null {
  return c.description ?? c.metadata?.startup_split_label ?? c.metadata?.partner_split_label ?? null
}

async function readPayeeAccounts(client: Stripe, payees: SplitPayee[]): Promise<Read['accounts']> {
  const out: Read['accounts'] = new Map()
  const { data } = await createAdminClient()
    .from('profiles')
    .select('id, stripe_account_id')
    .in('id', payees.map((p) => p.profileId))
  const byProfile = new Map(((data ?? []) as { id: string; stripe_account_id: string | null }[]).map((r) => [r.id, r.stripe_account_id]))
  for (const p of payees) {
    const accountId = byProfile.get(p.profileId) ?? null
    if (!accountId) {
      out.set(p.key, { accountId: null, state: 'not_connected' })
      continue
    }
    try {
      const account = await client.accounts.retrieve(accountId)
      out.set(p.key, { accountId, state: account.capabilities?.transfers === 'active' ? 'ready' : 'not_ready' })
    } catch (err) {
      log.warn('startup_split.account_unreadable', { payee: p.key, error: briefError(err) })
      out.set(p.key, { accountId, state: 'not_ready' })
    }
  }
  return out
}

/** Every Stripe fact the split needs, read fresh. Throws when Stripe does not answer. */
async function readStripe(client: Stripe): Promise<Read> {
  const since = Math.floor(STARTUP_SPLIT.startsAtMs / 1000)
  const raw = await listAll<Stripe.Charge>((after) =>
    client.charges.list({ created: { gte: since }, limit: 100, expand: ['data.balance_transaction'], ...(after ? { starting_after: after } : {}) }),
  )
  const ownGroup = (g: string | null | undefined) => !!g && (g.startsWith(STARTUP_SPLIT.groupPrefix) || g.startsWith('psplit_'))
  const charges: ChargeFacts[] = []
  const chargeSource: Read['chargeSource'] = new Map()
  for (const c of raw) {
    if (c.status !== 'succeeded' || !c.paid || c.currency !== 'usd') continue
    const bt = typeof c.balance_transaction === 'object' ? c.balance_transaction : null
    let passedOnCents = 0
    let isSpaceSale = false
    if (c.transfer_data?.destination) {
      isSpaceSale = true
      passedOnCents = c.transfer_data.amount ?? c.amount - (c.application_fee_amount ?? 0)
    } else if (c.transfer_group && !ownGroup(c.transfer_group)) {
      isSpaceSale = true
      const group = c.transfer_group
      const sent = await listAll<Stripe.Transfer>((after) => client.transfers.list({ transfer_group: group, limit: 100, ...(after ? { starting_after: after } : {}) }))
      passedOnCents = sent.filter((t) => t.metadata?.[STARTUP_SPLIT.metadataKey] !== '1').reduce((s, t) => s + t.amount - t.amount_reversed, 0)
    }
    let disputeNetCents = 0
    if (c.disputed) {
      const disputes = await client.disputes.list({ charge: c.id, limit: 10 })
      disputeNetCents = disputes.data.reduce((sum, d) => sum + (d.balance_transactions ?? []).reduce((s, t) => s + t.net, 0), 0)
    }
    charges.push({
      id: c.id,
      createdMs: c.created * 1000,
      amountCents: c.amount_captured || c.amount,
      refundedCents: c.amount_refunded ?? 0,
      stripeFeeCents: bt?.fee ?? 0,
      passedOnCents,
      isSpaceSale,
      disputeNetCents,
      label: chargeLabel(c),
    })
    // A transfer may name the charge as its source only when the money landed whole on Frequency.
    chargeSource.set(c.id, { sourceable: !c.transfer_data?.destination, currency: c.currency })
  }

  const sent = await listAll<Stripe.Transfer>((after) => client.transfers.list({ created: { gte: since }, limit: 100, ...(after ? { starting_after: after } : {}) }))
  const transfers: Read['transfers'] = new Map()
  for (const t of sent) {
    if (t.metadata?.[STARTUP_SPLIT.metadataKey] !== '1') continue
    const charge = t.metadata.charge
    const payee = t.metadata.payee
    if (!charge || !payee) continue
    const byPayee = transfers.get(charge) ?? new Map<string, SplitTransfer[]>()
    const list = byPayee.get(payee) ?? []
    list.push({ id: t.id, amount: t.amount, amount_reversed: t.amount_reversed, created: t.created })
    byPayee.set(payee, list)
    transfers.set(charge, byPayee)
  }

  const accounts = await readPayeeAccounts(client, STARTUP_SPLIT.payees)
  return { charges, transfers, chargeSource, accounts }
}

function buildLedger(read: Read): StartupSplitLedger {
  const payeeKeys = STARTUP_SPLIT.payees.map((p) => p.key)
  const byMonth = new Map<string, { chargeId: string; createdMs: number; label: string | null; countedCents: number }[]>()
  for (const c of read.charges) {
    const cents = countedCents(c, STARTUP_SPLIT)
    const key = monthKey(c.createdMs)
    if (!key) continue
    const list = byMonth.get(key) ?? []
    list.push({ chargeId: c.id, createdMs: c.createdMs, label: c.label, countedCents: cents })
    byMonth.set(key, list)
  }
  const months = [...byMonth.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    // A payment that counts 0 stays in: if it was paid before a refund, its target of 0 takes the money back.
    .map(([key, list]) => splitMonth(key, list, payeeKeys, STARTUP_SPLIT.capPerPayeeCents))
    .filter((m) => m.payments.some((p) => p.countedCents > 0 || read.transfers.has(p.chargeId)))

  const paid: StartupSplitLedger['paid'] = {}
  for (const [charge, byPayee] of read.transfers) {
    paid[charge] = {}
    for (const [payee, list] of byPayee) paid[charge][payee] = heldCents(list)
  }

  const payees: PayeeLedger[] = STARTUP_SPLIT.payees.map((p) => {
    const ledger: PayeeLedger = { key: p.key, name: p.name, paysOut: p.paysOut, account: read.accounts.get(p.key)?.state ?? 'not_connected', months: {}, owedCents: 0 }
    for (const m of months) {
      let share = 0
      let got = 0
      for (const row of m.payments) {
        share += row.shares[p.key] ?? 0
        got += paid[row.chargeId]?.[p.key] ?? 0
      }
      const owed = p.paysOut ? Math.max(0, share - got) : 0
      ledger.months[m.key] = { shareCents: share, paidCents: got, owedCents: owed }
      ledger.owedCents += owed
    }
    return ledger
  })

  return {
    live: startupSplitLive(),
    startsAtMs: STARTUP_SPLIT.startsAtMs,
    capPerPayeeCents: STARTUP_SPLIT.capPerPayeeCents,
    basis: STARTUP_SPLIT.basis,
    scope: STARTUP_SPLIT.scope,
    months,
    payees,
    paid,
  }
}

/** The ledger for /admin/money: null when Stripe is not connected here, 'unreadable' when it did not answer. */
export async function loadStartupSplit(): Promise<StartupSplitLedger | null | 'unreadable'> {
  if (!stripe) return null
  try {
    return buildLedger(await readStripe(stripe))
  } catch (err) {
    log.warn('startup_split.unreadable', { error: briefError(err) })
    return 'unreadable'
  }
}

/** The cron pass: bring every counted payment to its target for every payee whose account is ready.
 *  Off (dry run) unless STARTUP_SPLIT_LIVE. Never throws; one payment's failure does not stop the rest. */
export async function reconcileStartupSplit(): Promise<{ live: boolean; transfers: number; reversals: number; owedCents: number; failed: number } | null> {
  if (!stripe) return null
  const client = stripe
  const result = { live: startupSplitLive(), transfers: 0, reversals: 0, owedCents: 0, failed: 0 }
  let read: Read
  try {
    read = await readStripe(client)
  } catch (err) {
    log.error('startup_split.read_failed', { error: briefError(err) })
    return { ...result, failed: 1 }
  }
  const ledger = buildLedger(read)
  result.owedCents = ledger.payees.reduce((s, p) => s + p.owedCents, 0)
  if (!result.live) return result

  for (const m of ledger.months) {
    for (const row of m.payments) {
      for (const payee of STARTUP_SPLIT.payees) {
        if (!payee.paysOut) continue
        const account = read.accounts.get(payee.key)
        if (!account?.accountId || account.state !== 'ready') continue
        const target = row.shares[payee.key] ?? 0
        const held = read.transfers.get(row.chargeId)?.get(payee.key) ?? []
        const move = planPartnerMove(target, held)
        try {
          if (move.kind === 'transfer') {
            const source = read.chargeSource.get(row.chargeId)
            const t = await client.transfers.create(
              {
                amount: move.cents,
                currency: source?.currency ?? 'usd',
                destination: account.accountId,
                ...(source?.sourceable ? { source_transaction: row.chargeId } : {}),
                transfer_group: `${STARTUP_SPLIT.groupPrefix}${row.chargeId}`,
                description: `Start-up split, ${m.key}${row.label ? `: ${row.label}` : ''}`,
                metadata: { [STARTUP_SPLIT.metadataKey]: '1', charge: row.chargeId, month: m.key, payee: payee.key },
              },
              { idempotencyKey: `ssplit:${row.chargeId}:${payee.key}:${held.length}:${target}` },
            )
            result.transfers += 1
            log.info('startup_split.transferred', { charge: row.chargeId, payee: payee.key, cents: move.cents, transferId: t.id })
          } else if (move.kind === 'reverse') {
            for (const r of move.reversals) {
              const before = held.find((t) => t.id === r.transferId)?.amount_reversed ?? 0
              await client.transfers.createReversal(
                r.transferId,
                { amount: r.cents, metadata: { [STARTUP_SPLIT.metadataKey]: '1', charge: row.chargeId } },
                { idempotencyKey: `ssplit-rev:${r.transferId}:${before}:${r.cents}` },
              )
              result.reversals += 1
              log.info('startup_split.reversed', { charge: row.chargeId, payee: payee.key, cents: r.cents, transferId: r.transferId })
            }
          }
        } catch (err) {
          result.failed += 1
          log.error('startup_split.move_failed', { charge: row.chargeId, payee: payee.key, error: briefError(err) })
        }
      }
    }
  }
  return result
}
