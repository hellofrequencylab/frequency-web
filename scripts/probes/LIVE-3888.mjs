// LIVE-3888. Pins the consequence: a guest who joins a membership on a Space website with an email is told what they
// joined and the one step that makes it theirs, and the Space is told it gained a paying member. Facts that make it
// true: the first-payment insert in reconcileGuestMembership sends the welcome only when its own insert landed (never
// the 23505 race loser), the send can never throw into the webhook, the welcome carries the tier's benefits and a
// sign-in link prefilled with the guest's address, it goes to the address Stripe collected, and the Space owner is
// notified with no actor.
import { existsSync, readFileSync } from 'node:fs'
const read = (f) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const reconcile = read('lib/billing/space-subscriptions.ts')
const guestFn = reconcile.slice(reconcile.indexOf('async function reconcileGuestMembership'), reconcile.indexOf('export async function reconcileSpaceMembershipSubscription'))
const receipts = read('lib/billing/subscription-receipt.ts')
const welcome = receipts.slice(receipts.indexOf('export async function sendGuestSpaceMembershipReceipts'), receipts.indexOf('// ── 2. An operator puts a Space on a paid plan'))
const checks = [
  [/insert\(\[[\s\S]*if \(!error\) \{\s*await sendGuestSpaceMembershipReceipts\(\{[^}]*\}\)\.catch\(\(\) => \{\}\)/.test(guestFn), 'the guest insert does not send the welcome exactly once, best-effort'],
  [(guestFn.match(/sendGuestSpaceMembershipReceipts/g) ?? []).length === 1, 'the welcome is sent from more than the insert branch'],
  [/to: opts\.guestEmail/.test(welcome), 'the welcome does not go to the address the guest joined with'],
  [/tier\.benefits\.map/.test(welcome), 'the welcome does not say what the plan includes'],
  [/subscriptionPriceLabel\(opts\.sub\)/.test(welcome), 'the welcome does not say the price per period'],
  [/actionUrl: guestMembershipClaimUrl\(space\.slug, opts\.guestEmail\)/.test(welcome) && /\/sign-in\?next=\$\{encodeURIComponent\([^)]*\)\}&email=\$\{encodeURIComponent\(guestEmail\)\}/.test(receipts), 'the welcome carries no sign-in link prefilled with the guest address'],
  [/notifyEarner\(\{[\s\S]*actorProfileId: null[\s\S]*SPACE_MEMBER_PAID_NOTIFICATION_TYPE/.test(welcome), 'the Space owner is not told about the new guest member'],
  [/^\s*try \{/m.test(welcome) && /\} catch \(err\) \{\s*console\.error/.test(welcome), 'a failed welcome is not caught and logged'],
  [/sendGuestSpaceMembershipReceipts: receipts\.guestMembership/.test(read('lib/billing/receipt-wiring.test.ts')), 'no test pins the welcome to exactly once'],
  [existsSync('lib/billing/guest-membership-receipt.test.ts'), 'no test pins what the welcome says'],
]
const fails = checks.filter(([ok]) => !ok).map(([, why]) => why)
if (fails.length) {
  console.error(`LIVE-3888 failing: ${fails.join('; ')}`)
  process.exit(1)
}
console.log('LIVE-3888 ok: a guest member is welcomed once, with the account step, and the Space is told')
