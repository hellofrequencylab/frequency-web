# Embedded checkout — the standard for every money surface

**Status lives in [`docs/BUILD-BACKLOG.json`](BUILD-BACKLOG.json), not here.** This document explains
how an embedded checkout is built and why; whether a given creator is converted is a backlog row
(`LIVE-359`). Prose cannot be verified, so it does not keep score.

A buyer pays **on Frequency**. The card fields open under the button they pressed, the payment
resolves in place, and a confirmation replaces the form. Nobody is sent to `checkout.stripe.com`
unless that is the only way they can pay.

There are eight Checkout Session creators in this repo, enumerated by `LIVE-359`'s probe — the
list to trust, because this line said *nine* until the Supporter contribution was retired. They
must not be eight integrations.

---

## 1. The shape, in one table

| Layer | File | What it owns |
| :--- | :--- | :--- |
| **The seam** | `lib/billing/checkout-ui.ts` | The two Stripe asymmetries and the degrade. Entity-blind. |
| **Saved cards** | `lib/billing/saved-card.ts` | Customer resolution, fail-closed, and the parameter retry. |
| **The browser** | `lib/billing/stripe-browser.ts` | One memoised Stripe.js load, a watchdog, and the warm-up. |
| **The form** | `components/billing/checkout-{panel,form}.tsx` | Entity-blind. Takes a client secret, renders the card fields. |
| **The creator** | `lib/billing/*.ts`, `lib/commerce/checkout.ts` | Prices the thing, records its pending row, asks the seam for a session. |
| **The funds flow** | `lib/commerce/funds-flow.ts` | Commerce only: one seller is a destination charge, two or more are one platform charge with `transfer_group` and transfers to follow; the order records `funds_flow` ([ADR-1576](DECISIONS.md), `LIVE-621`). |
| **The transfer ledger** | `lib/commerce/transfers.ts` | A split order's sellers, paid after the charge: one `commerce_order_transfers` row per seller, planned at settle, created under the key `transfer:<row id>`, retried by `/api/cron/reconcile-transfers`, reversed from the webhook ([ADR-1614](DECISIONS.md), `LIVE-622`). |
| **The split refund** | `lib/commerce/split-refund.ts` | A refund or a lost dispute of a split order takes each seller's share back pro rata to their share of the gross (`proportionRefund`, exact to the cent), by one transfer reversal per row under the key `transfer-reversal:<row>:<from>-<to>`, after the buyer is refunded; a transfer never made is cancelled. What does not land is retried by the same cron ([ADR-1615](DECISIONS.md), `LIVE-623`). |
| **The lost chargeback, one seller** | `lib/commerce/dispute-reversal.ts` | When a dispute closes `lost` on a single-seller order, a ticket or a gift, the seller's transfer is reversed for the disputed amount, capped at what is left on it, and Frequency's fee on that amount is returned by the same call. One `commerce_dispute_reversals` row per dispute, written before any money moves; the same cron retries it, and staff get a bell after 8 tries ([ADR-2038](ledger/adr/ADR-2038.md), `LIVE-4671`, `LIVE-4674`). |
| **Telling the seller** | `lib/billing/dispute-notify.ts`, `lib/billing/dispute-closed-notify.ts` | A bell and an email when a dispute opens, and one more when it is won or lost. Sellers who shared one payment each read their own item and share, worked out by the same rule as the reversal ([ADR-2038](ledger/adr/ADR-2038.md), `LIVE-4675`). |
| **The action** | a `'use server'` module per surface | Decides whether the browser can mount a form, and hands back exactly one of two shapes. |
| **The control** | the buy button | Branches on what ARRIVED, renders the panel, and can always escape to hosted. |
| **Discovery stamp** | `lib/commerce/marketplace-entry.ts` via `proxy.ts` | The Market / Journey view, recorded at render so checkout can classify `network` without a client argument ([ADR-1419](DECISIONS.md), `LIVE-220`). Written only when missing, changed, or an hour stale ([ADR-1633](DECISIONS.md), `LIVE-711`). |

---

### Recovering a paid commerce order (LIVE-882)

A paid status records the payment. It does not prove that stock, accounting, a held booking,
Journey access, or receipts finished. The ordinary verified-session recorder resumes unfinished
steps for both a new paid order and an already-paid replay. Its service-only claim binds the
original session, payment intent, amount and currency. A bounded per-order lease fences concurrent
handlers; a failed required write releases the claim and fails the webhook so delivery can retry.
Each successful step is checkpointed independently. Refunds and cancellations refuse the claim.

Stock keeps its existing atomic inventory marker and accounting keeps its unique order key.
The decrement itself checks paid/fulfilled status while holding the order lock: a delayed stock
operation cannot subtract inventory after a refund already restored or skipped it. Strict paid booking
confirmation uses the same locked paid-order check, so failed refund cleanup cannot permit a delayed
confirmation after refund status committed.
Paid Journey access uses the canonical adoption path with checked practice preparation. The
actual lesson permission (legacy active adoption) and solo enrollment/provenance commit in one
order-locked RPC. A full refund uses the same order lock to revoke only unfinished order-owned
access. Both verified full-refund replay entrances resume the same strict unwind after status became
refunded: accounting reversal, booking cancellation, access revoke and atomic stock restoration.
The reversal keeps its existing unique order key and restoration keeps its existing atomic marker,
so replay repairs a missing write without duplicating completed effects. Partial refunds retain their
existing access and stock policy. Free/other-order access and completed Journeys remain intact.
Creator rewards and adoption counters retain their existing best-effort
contract; this recovery does not claim exactly-once reward issuance. Split transfers keep their
existing durable transfer/reversal ledger and reconciliation process, with captured payees.

New commerce receipts use stable order/recipient identities in the existing notification and email
outbox keys. An outbox acceptance is distinct from final email delivery, which remains the queue's
responsibility. Historical paid/fulfilled orders predate these identities: their receipt state is
`suppressed_legacy` (delivery unverified), not a delivered/completed claim. They can repair required
access, stock and accounting, but historical missing receipts require review and are not resent
automatically. A repeated migration apply never suppresses receipt work introduced afterward.

## 2. Adding a creator — the whole recipe

**1. Take a `ui` option, default hosted.**

```ts
ui?: CheckoutUi                                     // 'hosted' | 'elements'
const ui: CheckoutUi = opts.ui === 'elements' ? 'elements' : 'hosted'
```

Defaulting to hosted is what makes this safe to land creator by creator: every existing caller keeps
today's behaviour until it opts in.

**2. Route BOTH halves through the seam.** Never hand-write the fields.

```ts
...checkoutReturnFields(ui, { successUrl, cancelUrl }),   // in the create call
return resolveCheckoutSession(session, ui, 'tips')        // at the return
```

**3. Return the client secret through the action, and let the control branch on it.**

```ts
if (r.error) return fail(r.error)
if (r.clientSecret) return ok({ clientSecret: r.clientSecret, sessionId: r.sessionId })
if (!r.url) return fail('Could not start checkout.')
return ok({ url: r.url })
```

**4. Ask for the on-page form only when the browser can mount it.**

```ts
ui: opts?.forceHosted ? 'hosted' : onPageCheckoutAvailable() ? 'elements' : 'hosted',
```

**5. Render the panel, warm Stripe on intent, and pass `forceHosted` in the fallback.**

**6. Settle from your own success handler.** Write a `settle<Thing>Action(sessionId)` that calls your
recorder's `record<Thing>FromSessionId`, and pass it as `onPaid`:

```ts
onPaid={sessionId ? () => settleTicketAction(sessionId) : undefined}
```

Without it your confirmation is a promise nothing has made true — see §3. The action needs no
session gate (the payer may be a guest) and must never be fatal: a thrown reconcile behind a
successful charge would send someone who already paid back to pay again.

That is the change. If it is longer than that, the seam is being bypassed.

---

## 3. The six things that have actually gone wrong

Each of these shipped or nearly shipped. They are the reason the seam exists.

### 🔴 `!session.url` is TRUE for every on-page session

`createCommerceCheckout` guarded its order-linking step on `!session.url`. An `elements` session
returns `url: null` **by design**. Turning the form on without touching it would have marked every
commerce order `failed` and expired a session the buyer was about to pay — while typechecking
perfectly.

**Rule:** post-create bookkeeping asks `resolveCheckoutSession` whether there is anything to hand
back. It never asks about the URL.

### 🔴 A fallback that re-asks for the form that just failed

Every control has an `onFellBack` escape. Each one called its action again — which re-read the
publishable key, found it set, and issued **another** elements session. The control looked for a
redirect URL, found none, and dead-ended the buyer. Two Stripe sessions and two pending rows per
attempt, and no route to paying.

**Rule:** a fallback passes `forceHosted: true`. Enforced by
`components/billing/onpage-callers.test.ts`.

### 🔴 The two waits were SEQUENTIAL

Nothing asked for Stripe.js until a client secret existed to render, so the buyer waited for the
server to build a session **and then** for the script.

**Rule:** `warmStripeBrowser()` on intent (hover / focus / touch) and again at the top of the click
handler. It stays intent-driven, never on mount: `@stripe/stripe-js/pure` exists so a third-party
script is not fetched for every visitor who opens a page.

### 🔴 Status values are not shared between tables

`space_donations` accepts `abandoned`. `event_tickets` and `tips` do **not** — they take `failed`.
Copying one abandon arm to another table is a check-constraint violation at runtime.

**Rule:** read the live constraint before writing a status value. The compiler cannot help.

### 🔴 The path that keeps the buyer here is the one the backstop never covered

`confirm({ redirect: 'if_required' })` is the whole feature: a card that needs no extra step resolves
in place. It also means the buyer **never navigates**. So the session's `return_url` — carrying
`session_id={CHECKOUT_SESSION_ID}` and written as the webhook's backstop — is visited only on the
rare redirect (3DS, a bank app), and the reconcile behind it was unreachable on the path that had
become the default. An on-page purchase had **one** way to become real, behind a confirmation panel
that had already promised a ticket and a receipt.

**Rule:** the seam hands `sessionId` back with the `clientSecret`, and the control passes a settle to
`CheckoutPanel` as `onPaid`. The panel **awaits** it before confirming. Both settles are safe to run
— the settle is one conditional `update … where status = 'pending' returning …`, so whichever
arrives second flips nothing and sends nothing. The webhook stays the guarantee
([ADR-1377](DECISIONS.md)). Commerce, tips and Space gifts use the same `onPaid` path
([ADR-1407](DECISIONS.md), `LIVE-367`).

### 🔴 The compiler cannot help AT ALL on the Stripe side

The `stripe` package ships **no type declarations**. `Stripe.*` is `any` throughout. A wrong enum, a
rejected parameter or a misspelled field is a **runtime** failure in a money path.

**Rule:** anything uncertain gets a retry that drops the uncertain part rather than the sale — see
`createAllowingSavedCard`. And the degrade is always LOUD.

---

## 3b. The buyer-facing contract — eight states, one screen area

The owner specified this after buying on a live event ([`LIVE-366`](BUILD-BACKLOG.json),
[ADR-1377](DECISIONS.md)). It is the layout every checkout control composes, not a per-surface
choice.

| # | State | Where it lives |
| :-- | :--- | :--- |
| 1 | The **button leads** and names its price: `Get tickets - $44` | the control |
| 2 | A row of **card marks** sits under the button | `components/billing/payment-marks.tsx` |
| 3 | The options (tiers, amount) sit under the marks | the control |
| 4 | Pressing the button opens the card layer **between** the button and the marks, pushing both it and the options **down** | the control's render order |
| 5 | The trigger goes **quiet** while open, and still folds the drawer back up | the control |
| 6 | Every payment method is in that one layer | `checkout-form.tsx` — `layout: accordion`, `defaultCollapsed: false` |
| 7 | It ends in a **confirmation with a close button** | `checkout-panel.tsx` |
| 8 | The receipt and the seller notice are already queued | §7, and the settle in §3 |

Four things that are easy to get wrong and are each pinned by a test:

- **The trigger goes quiet for a reason, not for decoration.** With the layer open, Stripe renders
  its own amber "Pay $44". Two stacked amber buttons is the screen the owner called confusing, so
  only one control on screen moves money and while the drawer is open it is Stripe's. A **greyed
  control that does nothing** is worse than no control, so the quiet one collapses the drawer.
- **Collapsing keeps the session.** Re-opening is then instant AND reserves no second seat.
- **Changing the price drops it.** A form built for $44 must never sit under an $88 button, so
  selecting another tier or editing the amount invalidates the session.
- **A price in a CTA is a promise.** Where there is no price this control may charge — a free tier,
  a members ticket the viewer cannot buy — it names no number at all.
- **And so is a price anywhere else a stranger reads it** ([ADR-1494](DECISIONS.md)). The same rule
  runs outside the control: a card, a Space's events block, and the schema.org `Offer` on all three
  event faces each withhold the number when the payee has no completed Connect account, because
  `canSellTickets` says the money cannot land. The predicate is `buyerMaySeePrice`
  (`lib/events/ticket-eligibility.ts`), and the distinction it draws is between an **offer** and a
  **fact**: in tickets mode the number is an offer to take money, while an RSVP-mode price is
  collected at the door and stays. Withheld is **nothing**, never `Free`, and the buyer is told
  `TICKETS_NOT_READY` and nothing about whose account is missing.

`appearanceFromTokens()` draws Stripe's fields from the live CSS custom properties with **no hex
fallbacks**, and removes the `.Block` stroke around the Link / saved-card panel. A stroke there puts
a box inside the card the layer already lives in.

---

## 4. The degrade ladder

The on-page form is an **enhancement over a working redirect**. Every way it can fail ends with a
buyer who can still pay:

| Failure | What happens |
| :--- | :--- |
| No publishable key | The server never asks for elements. Hosted, as before. |
| Stripe returns no client secret | `resolveCheckoutSession` logs and returns the hosted URL. |
| Stripe.js will not load (blocked, offline, 10s watchdog) | `onFellBack` → the action again with `forceHosted` → hosted page. |
| `confirm()` throws | Same escape. |
| A saved-card parameter is rejected | One retry without it. The convenience is dropped, never the sale. |
| Physical goods in the cart (LIVE-346) | Hosted Checkout, which collects a validated shipping address. The on-page form has no Address Element. Digital / Journey / booking stay on-page. |

Every rung logs. A silent degrade would read as "on-page checkout is live" while every buyer was
quietly being redirected.

---

## 5. Saving a card

A card can only be saved against a Stripe **customer**, and before `LIVE-362` no one-time creator
attached one.

- **Fail closed on the read.** A PostgREST failure arrives in `error`, not as a throw. Treating an
  unreadable row as "no customer yet" mints a **second** customer for a member who already had one,
  and that split is permanent: subscriptions, invoices, saved cards and the billing portal land on
  two customers with nothing able to say which is theirs. Refusing costs one retryable purchase.
- **A guest gets nothing.** No profile to hold an id, and `customer_email` cannot coexist with
  `customer`.
- **Write the minted id back on settle**, guarded on the column still being null so it can only ever
  fill a gap.
- **Stripe renders the checkbox**, so the regional consent wording it must show comes with it.

---

## 6. What enforces this

| Guard | What it fails |
| :--- | :--- |
| `components/billing/onpage-callers.test.ts` | A caller that reads only one shape · a fallback with no `forceHosted` · a control that mounts the form without warming Stripe · a module that asks for elements without reading `clientSecret` |
| `lib/billing/checkout-kind-contract.test.ts` | A creator with no `metadata.kind`, or a kind with no recorder |
| `lib/billing/receipt-address.test.ts` | A creator that resolves no address for the payer |
| `lib/billing/take-rate-ladder.test.ts` | A fee-receipt write that could fail a live sale |
| `LIVE-359`'s probe | A creator that does not route both halves through `checkout-ui` |
| `app/(main)/events/[slug]/ticket-button.states.test.tsx` | The eight states, by DOCUMENT POSITION: marks above the button · no price in the label · a session reused across a collapse · a session surviving a tier change |
| `components/billing/checkout-panel.settle.test.tsx` | A confirmation shown before the settle resolves · a thrown settle reaching the buyer · a confirmation with no close control |
| `app/(main)/events/[slug]/ticket-actions.settle.test.ts` | A settle with no kill switch, no shape check, no limiter, or one that turns a reconcile failure into an error after a charge |
| `LIVE-366`'s probe | A seam that stops handing back `sessionId` · a door mounting the panel with no settle · card marks hoisted above the button |
| `LIVE-3782`'s probe | A Space checkout creator (tickets, shop, memberships, donations, the Space plan, a domain purchase) that takes money in a practice sandbox. A new Space creator asks `sandboxRefusal` (`lib/spaces/sandbox-guard.ts`) before Stripe, and the probe lists it |

⚠️ **Every one of these guards has passed a mutation it should have caught at least once**, by
matching a name in a comment, an import line, a type annotation, a function definition, or the file
rather than the function. **Match the ACT — `foo(` — never the identifier**, and blank comments
first.

---

## 7. Money mail

Every loop sends a first-party receipt to the payer and a notice to the earner, from the settle, via
the durable outbox. None can fail the sale (module-level try/catch, `sendMoneyReceipt` returns
`false`, and the call sites add `.catch()` anyway).

Three things to know:

- **`emailShell` is THE wrapper, and it is exported.** Compose your body, hand it there, and a tip
  receipt is the same object as a ticket receipt. It used to be private, and three money modules
  each hand-rolled a bare `<div>` with no document, logo or footer.
- **A receipt passes `RECEIPT_FOOTER`** ([ADR-1376](DECISIONS.md)). The shell's default footer says
  the reader joined Frequency, which is false for a signed-out donor and for every guest payer, and
  it is the one line a confused recipient acts on — by marking it spam. A receipt is also
  transactional, so it carries no unsubscribe control; the sender address line stays, because that
  is the part CAN-SPAM does not exempt.
- **A missing `RESEND_API_KEY` loses every receipt silently.** `sendRawEmail` returns `{ id: null }`,
  the outbox job succeeds, and the message is gone — one `console.warn` is the only trace.
- **Mail is queued, not sent.** `enqueueEmail` writes a `notification_queue` row; `/api/cron/process-queue`
  drains it every two minutes (`vercel.json`). Expect a receipt inside ~3 minutes. Later than that
  and the problem is upstream of the queue.

---

## 8. What the subscription creators must not drop

All eight Checkout Session creators now route through the seam in §2. `LIVE-359`'s probe is the list to trust. The remaining risk is not a missing form, it is a renamed metadata key.

Crew is the one creator that must emit **no** `kind`: the member-entitlement allowlist is `mode === 'subscription' && !metadata.kind` (SCAN-541). A one-time Crew gift (`createCrewGiftCheckout` in `lib/billing/crew-gift-checkout.ts`, LIVE-3814; no longer offered on any page since the owner ruled Crew monthly only, LIVE-4362, but kept so a gift already paid stays recorded) is the opposite case: `mode: 'payment'` at the giver's amount under the Crew Product, stamped `kind: 'crew_gift'` so it can never grant a tier, and booked once as Crew `dues` (like a monthly Crew invoice; there is no donation rail, ADR-1570) by `recordCrewGiftFromSession` on the shared `recordPaidCheckout` list. The Space plan and household bundle stamp `kind` on both the session and `subscription_data.metadata`, because `lib/billing/space-subscriptions.ts` and `lib/billing/bundle-seats.ts` read those keys to grant access. A dropped or reshaped key there does not fail a build. It silently stops granting access to someone who paid. The round-trip tests in `lib/billing/membership-metadata-roundtrip.test.ts` and `lib/billing/subscription-onpage.test.ts` are the gate.

---

## 9. The price and fee rules every creator follows

These are owner rulings ([ADR-1978](DECISIONS.md), 2026-11-18 and 2026-11-19). Each lives in one
module; a creator asks it and never restates the number.

- **The $3 floor.** A new paid ticket tier, product, variant, Journey price or admin event price asks
  `sellingPriceError()` in `lib/billing/paid-price-floor.ts` (`PAID_PRICE_MIN_CENTS`, LIVE-2448). Free
  stays free, a price stored before the rule keeps selling, tips and donations keep their $1 minimum.
- **The card fee.** Priced once in `lib/billing/processing-fee.ts` and switched on by an effective
  date, `CARD_FEE_PASS_THROUGH_FROM`, read by `lib/billing/card-fee.ts` (`cardFeeCentsAt`,
  `sellerFeesAt`). The application fee is Frequency's fee plus the card fee; `platform_fee_cents` stays
  Frequency's fee alone. A split order carries each share's part in
  `commerce_order_transfers.processing_fee_cents` (LIVE-2421). The owner's date is February 1, 2027;
  the gate is in [RUNBOOKS](RUNBOOKS.md#card-fee-pass-through).
- **Guest covers the card fee is the seller's choice.** For tickets it is a price, not a flag:
  `allInPriceCents()` reprices a fixed tier so the host keeps what they typed, and checkout adds
  nothing (LIVE-2450). For shop, Space membership and donation sales it is one Space-wide opt-in
  (`spaces.preferences.guestCoversCardFee`, set on the Get paid page, off by default, LIVE-2472):
  `lib/billing/guest-card-fee.ts` decides, and each creator adds `guestCoversCardFeeCents(price)` as
  its own "Card processing" line. The stored sale amount is what the buyer paid, Frequency's fee is
  worked on the price alone, and a session carrying the line always opens hosted so the line is seen
  before payment. A cart split across sellers adds nothing.
- **Donations carry no finder's fee.** `DONATION_FINDERS_FEE_CENTS` is 0 whoever the donor is
  (LIVE-2449); the card fee still passes through from the date.
- **The Founding Year is paid now, never a trial.** Yearly Business ($441) or Collective ($990) bought
  before February 1, 2027 by a Space with no locked price is the Founding Year (owner, 2026-11-23,
  LIVE-2541). `lib/billing/founding-year.ts` holds the prices and the paid year (Feb 1, 2027 to Jan 31,
  2028). The session charges a one-time Founding Year line today and holds the plan's yearly price with
  `trial_end` on February 1, 2028, so Stripe files it `trialing`; `metadata.founding_year = 'prepay'` is
  how the receipt, the trial-ending notice and the Founder record tell it from a real trial. The Founder
  row is written from the paid session (`lib/billing/founding-year-record.ts`), never from the held
  subscription.
- **A Founding Year is paid before any setup (LIVE-4210, owner card 2026-12-16 "Pay first, hide the free
  card").** Someone with no Space who presses a Founding Year button lands on the public `/founding/<plan>`
  page (`lib/pricing/founding-links.ts`). A visitor gives an email and goes straight to the card
  (`startFounderGuestCheckout`, LIVE-4230); once paid, `finishFounderGuest` signs them in from the paid
  session, once (`guestSignInAllowed`). Only an address that already has an account types the `/join` code
  first, so a payment never opens someone else's account.
  `startFounderCheckout` (`lib/founder/pay-first-actions.ts`) makes a private placeholder Space marked
  `preferences.founderPayFirst` and opens its checkout through `startSpaceLoadoutCheckout`, the same seam
  every Space plan uses. After paying, `/spaces/<slug>/welcome` books the 15-minute setup call first; the
  name, the offer and the look are optional. `components/founder/theme-upsell-slot.tsx` is the one place the
  theme buyout button goes on that step.
- **The server decides what is paid, never the browser.** The free door of a paid thing refuses on
  its own: `createBooking` refuses a service with a linked product while `bookingDepositsLive()` is
  true (SEC-029), `joinTier` refuses a paid membership tier while billing is live (SEC-028), and the
  `trg_b_event_rsvps_ticket_seat` trigger refuses a member's own Going or waitlist row on a ticketed
  event unless a ticket linked it or the member hosts (SEC-027). A new free door beside a paid one
  needs the same server-side refusal.
