# Hunt one-seller funds flow (D7, FH-035)

Status is the ledger (`pnpm ledger:view FH-035S`), never this file. Owner role for this decision: Finance and legal.

**Approved by the owner as drafted.** Daniel approved the one-seller funds flow on 2026-11-29, in the project thread, in these words: "I approve FH-028S, FH-023, FH-035 and FH-045 as drafted." The position below is the 2026-11-10 product draft, word for word. Nothing here is legal advice.

## The approved position

- **One accountable seller** for the first paid pilot, selling an Experience Pass as a tier on a canonical Event ticket. Destination charges through the existing ticket and Stripe path; no new money rail.
- **A Hunt claim never moves money or activates an entitlement.** A signed Stripe delivery settles the canonical ticket or order; the pass is projected from that, one entitlement per valid seat.
- **Refunds and capacity** follow the canonical rules: full refund revokes unused entitlements, partial refund needs an explicit seat mapping, a used benefit opens a service case rather than reopening inventory.
- **Daily reconciliation** during the pilot, by currency and provider account, with finance owning exceptions. Freeze sales if payee authority drifts.

## What the approval does not settle

The draft named points that need a person with legal, privacy or finance authority. The owner's approval of the draft does not answer them, and no agent can. They are ledger row FH-035S:

- Seller and payee identity, tax responsibility, charge and refund allocation, ticket terms, provider readiness, and a list of live payment evidence gaps by path with owners.

Before the first real-money sale, FH-035S is recorded in `docs/hunts/FUNDS-FLOW-REVIEW.md` with who decided each point and when. Until then the Hunts switches this depends on stay off.

## Where this is used

What is built against this flow: [Experience Pass binding](EXPERIENCE-PASS-BINDING.md), [paid ticket authority](PAID-TICKET-AUTHORITY.md), [store items](STORE-ITEMS.md), [refunds and disputes](REFUNDS-AND-DISPUTES.md) and the [pilot commerce checklist](PILOT-COMMERCE.md).
