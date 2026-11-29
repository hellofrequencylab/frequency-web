# Hunt contact policy (D4, FH-023)

Status is the ledger (`pnpm ledger:view FH-023S`), never this file. Owner role for this decision: Privacy and CRM.

**Approved by the owner as drafted.** Daniel approved the contact policy on 2026-11-29, in the project thread, in these words: "I approve FH-028S, FH-023, FH-035 and FH-045 as drafted." The position below is the 2026-11-10 product draft, word for word. Nothing here is legal advice.

## The approved position

- **Opt-in per named Space, channel and purpose.** An unchecked box, shown after the benefit is earned or from a voluntary follow link. Email only to start, using the verified account email resolved server-side.
- **Equal outcomes.** Decline and accept give the same progress, access, rewards and prices. The copy never trades a reward for consent.
- **Records.** Each opt-in stores consent version, time, source and the named Space. A second merchant's choice is a separate record. No sponsor gets a combined roster.
- **Withdrawal** suppresses first, then updates scope and downstream audiences. Global suppression stays authoritative. Erasure never re-enables sends.
- **Essential messages** (a reward ready, a closed stop) use essential content only and are checked independently of marketing consent.
- **Player area** shows consent history, withdrawal, and data access and deletion intake.

## What the approval does not settle

The draft named points that need a person with legal, privacy or finance authority. The owner's approval of the draft does not answer them, and no agent can. They are ledger row FH-023S:

- Jurisdiction and exact retention periods, California privacy and email-rule review, and the adults-only versus youth policy.

Before any venue receives a player contact, FH-023S is recorded in `docs/hunts/CONTACT-POLICY-REVIEW.md` with who decided each point and when. Until then the Hunts switches this depends on stay off.

## Where this is used

What is built against this policy: `lib/hunts/consent.ts` (per-Space opt-in records, withdrawal, equal outcomes).
