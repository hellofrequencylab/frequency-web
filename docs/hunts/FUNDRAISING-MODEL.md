# Hunt beneficiary and sponsor model (D8, FH-045)

Status is the ledger (`pnpm ledger:view FH-045S`), never this file. Owner role for this decision: Legal and finance.

**Approved by the owner as drafted.** Daniel approved the beneficiary and sponsor model on 2026-11-29, in the project thread, in these words: "I approve FH-028S, FH-023, FH-035 and FH-045 as drafted." The position below is the 2026-11-10 product draft, word for word. Nothing here is legal advice.

## The approved position

- **Free play.** Donating is optional, separate and receipted. Public progress separates promised from paid.
- **Approved beneficiary and a capped sponsor pledge**, with a verified payee and documented settlement. Settled gifts are reported apart from pledges.
- **No chance-based prize mechanics.** Any raffle or draw design fails template review pending dedicated legal authorization.

## What the approval does not settle

The draft named points that need a person with legal, privacy or finance authority. The owner's approval of the draft does not answer them, and no agent can. They are ledger row FH-045S:

- Beneficiary status and payout capability, agreement and reporting terms, tax copy, donor consent, jurisdiction, and the refund policy with a beneficiary contact.

Before a first gift or sponsor pledge is taken, FH-045S is recorded in `docs/hunts/FUNDRAISING-MODEL-REVIEW.md` with who decided each point and when. Until then the Hunts switches this depends on stay off.

## Where this is used

What is built against this model: gifts (`lib/hunts/donation-sync.ts`) and sponsor milestones (`lib/hunts/sponsor-settlement.ts`), both dark. The provider acceptance runs are FH-046T and FH-047T.
