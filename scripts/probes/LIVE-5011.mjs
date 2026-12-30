// Run actual settlement replay and gift handover against a single in-memory paid order.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { loadProbeModule as load } from '../lib/probe-module.mjs'

const { deliverDigitalOrder, redeemSpaceGiftCard } = load('lib/commerce/digital-delivery.ts', {
  './gift-cards': load('lib/commerce/gift-cards.ts'),
  './delivery': load('lib/commerce/delivery.ts'),
  './download-links': load('lib/commerce/download-links.ts'),
})
const session = {
  id: 'cs_fixture', payment_status: 'paid', payment_intent: 'pi_fixture',
  amount_total: 2800, currency: 'usd', metadata: { kind: 'commerce_order' },
}
const order = {
  id: 'order', status: 'paid', owner_space_id: 'studio', metadata: { marker: 'retain' },
  stripe_checkout_session_id: session.id, stripe_payment_intent_id: session.payment_intent,
  currency: session.currency, amount_cents: session.amount_total, fulfillment_status: 'pending',
}
const item = {
  id: 'gift', order_id: order.id, title: 'Gift', qty: 2, unit_cents: 1400,
  commerce_products: { product_kind: 'digital', metadata: { delivery: { mode: 'gift_card' } } },
}
let failDelivery = true
let beforeWrite
const client = {
  from(table) {
    assert.ok(['commerce_orders', 'commerce_order_items'].includes(table))
    const row = table === 'commerce_orders' ? order : item
    const filters = []
    let patch, single = false
    return {
      select() { return this },
      update(change) { assert.equal(row, order); patch = change; return this },
      eq(key, value) {
        filters.push(() => (key === 'metadata' ? JSON.stringify(row[key]) : row[key]) === value)
        return this
      },
      in(key, values) { filters.push(() => values.includes(row[key])); return this },
      contains(key, value) {
        const requested = value.giftCards[0]
        filters.push(() => row[key].giftCards.some(c => Object.keys(requested).every(k => requested[k] === c[k])))
        return this
      },
      limit(n) { assert.equal(n, 1); return this },
      maybeSingle() { single = true; return this },
      then(resolve) {
        if (patch && beforeWrite) { beforeWrite(); beforeWrite = undefined }
        if (!filters.every(fn => fn())) return resolve({ data: single ? null : [] })
        if (patch?.fulfillment_status && failDelivery) return resolve({ error: { message: 'fixture outage' } })
        if (patch) Object.assign(row, structuredClone(patch))
        resolve({ data: structuredClone(single ? row : [row]) })
      },
    }
  },
}

// Execute the entire settlement function, including the real checkpoint and finally paths.
const file = 'lib/commerce/checkout.ts'
const src = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
const fn = src.statements.find(n => ts.isFunctionDeclaration(n) && n.name?.text === 'settleCommerceSession')
assert.ok(fn?.body)
const compiled = ts.transpileModule(fn.getText(src), { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText
const steps = { finance: true, inventory: true, booking: true, journey: true }
const receipts = []
let releases = 0
const deps = {
  db: () => client, shippingDetailsFromSession: () => null,
  takePaidOrdersOutOfCart: async rows => assert.deepEqual(rows, []),
  deliverDigitalOrder,
  sendOrderReceipts: async (payload, flags) => { assert.equal(flags.strict, true); receipts.push(payload) },
  settlementRpc: async (name, args) => {
    assert.equal(args._order, order.id)
    if (name === 'claim_commerce_settlement') return { state: 'claimed', steps: { ...steps } }
    if (name === 'release_commerce_settlement') { releases++; return true }
    assert.equal(name, 'advance_commerce_settlement')
    if (args._step !== null) { assert.equal(args._step, 'receipts'); steps.receipts = true }
    return true
  },
}
const settle = new Function(...Object.keys(deps), compiled + '\nreturn settleCommerceSession')(...Object.values(deps))
assert.equal(await settle({ ...session, payment_status: 'unpaid' }), false)
await assert.rejects(settle(session), /fixture outage/)
assert.equal(releases, 1)
assert.equal(steps.receipts, undefined)
assert.equal(receipts.length, 0)
const issued = order.metadata.giftCards.map(c => c.code)
assert.equal(issued.length, 2)
assert.equal(new Set(issued).size, 2)
failDelivery = false
assert.equal(await settle(session), true)
assert.equal(steps.receipts, true)
assert.equal(order.fulfillment_status, 'delivered')
assert.equal(order.metadata.marker, 'retain')
assert.deepEqual(receipts[0].deliveries[0].codes.map(c => c.code), issued)
assert.equal(await settle(session), true)
assert.equal(receipts.length, 1)
assert.equal(releases, 3)

const spend = { spaceId: 'studio', code: issued[0], cents: 300, by: 'staff' }
assert.equal((await redeemSpaceGiftCard(client, { ...spend, spaceId: 'other' })).ok, false)
assert.deepEqual(await redeemSpaceGiftCard(client, spend), { ok: true, balanceCents: 1100 })
const saved = structuredClone(order.metadata)
beforeWrite = () => { order.status = 'refunded' }
assert.equal((await redeemSpaceGiftCard(client, spend)).ok, false)
assert.equal(order.status, 'refunded')
assert.deepEqual(order.metadata, saved)
assert.deepEqual(await deliverDigitalOrder(client, order.id), [])
console.log('LIVE-5011 passed. A failed handover retries with the same codes, sends one receipt and protects refunded balances.')
