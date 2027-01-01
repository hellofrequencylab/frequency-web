// THE PLAN STORY — the approved narrative spine, and NOTHING ELSE.
//
// 🔴 THIS FILE HAS NO IMPORTS, AND THAT IS ITS WHOLE POINT (ADR-1368). It was carved out of
// lib/pricing/pricing-page.ts, which is a fine home for a server surface and a bad one for a copy
// constant: that module pulls a nine-import runtime chain (catalog-config, loadout, plans, gates,
// feature-tiers, beta, defaults, pricing-grid, billing/pricing-keys), so any module that wanted one
// approved SENTENCE had to take the whole pricing engine with it.
//
// ADR-1363 hit exactly that wall. A retired plan argument sat in a page-editor block DEFAULT
// (components/page-editor/blocks/dawn.tsx, PlanBand), the house rule is READ, never typed
// (ADR-916, ADR-1337, ADR-1350), and the derivation was still refused — because dawn.tsx reaches the
// pricing seam only through a TYPE-ONLY import that erases at compile, and importing pricing-page.ts
// would have pulled that chain into the marketing block library, which the page-editor renderer
// reaches broadly. The gates that price a fan-out (check:build-budget, check:og-trace,
// check:shell-weight, check:build-fanout) run ONLY in postbuild on Vercel, so the cost could not be
// measured before merging, and AGENTS.md is explicit that an unmeasured artifact change is the
// 2026-08-11 incident's shape. ADR-1363 named the fix: "the clean path is a leaf module holding
// PLAN_STORY with no imports of its own". This is that module.
//
// ⚠️ KEEP IT A LEAF. An import here is not a local change: it re-prices every surface that reads the
// spine, including the client-side block library, and it does so in a place no CI gate can see.
// Plain string literals only. If you need a computed figure, it belongs in pricing-page.ts, which is
// where the catalog, the gates and the grid already live.
//
// VOICE NOTE (CONTENT-VOICE §10): every string here is plain, honest, skeptic-proof, names what the
// thing is, never narrates the reader's feelings, makes no health claim, and uses NO em dashes.

/** The one narrative spine every pricing/marketing surface can reuse verbatim: what is free, WHY a
 *  plan, and how the network fee works, stated so a skeptic believes it. No em dashes.
 *
 *  THE THREE CARDS (owner 2026-12-14, ADR-2021). Joining is free and so is opening a Space. Crew backs the work
 *  at any amount, Business sells, Collective partners; Network sits below them for one organization with locations. Selling starts at Business, your own people cost 0%, and one
 *  capped finder's fee applies once to a customer Frequency introduces (ADR-1978). Card processing
 *  applies to paid transactions and is the seller's.
 *
 *  Plan NAMES may appear here (they are the canon in docs/NAMING.md); prices and percentages never do.
 *  A surface that needs a figure reads it from the catalog or the rate vector beside this sentence. */
export const PLAN_STORY = {
  /** The whole spine in one breath. */
  spine:
    'Frequency is where your local community happens. People join free and open a Space free. Business sells. Frequency takes no fee on your own people beyond card processing, and one capped finder’s fee, once, on a customer it introduces.',
  /** The three lines on their own (CORE-MODEL §1), for a surface that already has its own first
   *  sentence: the site description, the llms.txt header. PROG-R8 (ADR-1499) added this so the
   *  <meta> description and the crawler corpus READ the lines rather than retype them; the spine
   *  above keeps them too, because the home document's hero is the spine verbatim. */
  lines: 'People join free and open a Space free. Business sells.',
  /** The plans in one line (owner 2026-12-02, LIVE-2754): three plans, one verb each, joining free, and
   *  Network named once for the one organization with locations. Replaces the six-tier ladder (ADR-1709). */
  ladder:
    'Three cards. Member is free, always. Business sells. Collective partners. Crew is a way to back the work at any amount, and Network is there for one organization with locations.',
  /** WHY a plan, in the model's own terms: a Space is free, and Business is where selling starts. Every surface interpolates this instead of arguing it again. */
  paid:
    'Opening a Space is free, during the beta and after it. Business is where selling starts, and the pricing page shows which tools, limits, selling options and fees apply to each plan. Crew is a way to back the work, at any amount.',
  /** The doors in one line (owner rulings 2026-12-12, LIVE-3672): every paid plan has every tool; the plans
   *  differ by size and selling. The /pricing body and its FAQ read this. (`paid` above stays as it is because
   *  the editable /pricing template reads it and its words are pinned by visual baselines.) */
  everyTool:
    'Members are always free, and so is opening a Space. Every paid plan has every tool, Vera included: Business is where selling starts and the limits grow, and Collective links partner groups.',
  /** The selling line (ADR-1709, ADR-1978): only a paying account takes money. Selling is Business
   *  and up; Crew takes donations and tips, and sells nothing. */
  selling:
    'Selling starts at Business: paid tickets, paid memberships, a shop and booking deposits. Crew sells nothing. It takes donations and tips.',
  /** The fee line (ADR-1978): 0% on your own people, card processing passed through, and ONE finder's
   *  fee, charged once and capped. No figure here: the rate and the cap are read beside this sentence. */
  rate:
    'On a paid plan there is no platform fee on your own people, though card processing still applies. A customer Frequency introduces costs one finder’s fee, charged once on their first purchase and capped, and from then on they are your own. Non Profit pays no finder’s fee. Tips have no platform fee on any plan, though card processing still applies, and they come with Crew. See /pricing for the current rate and cap.',
  /** The meter framing: plan tools and limits vary, and a full meter stops new writes without taking
   *  anything away. */
  meters:
    'Space tools and limits depend on the plan. A full meter only stops new writes. It never hides, deletes, or locks what is already there.',
  /** The Space and Crew upsell in one line, for any surface that opens a Space: the page, the doors, the
   *  emails. The requirement is ADR-810's creation gate, which bites when the beta ends. */
  crewSpace:
    'Opening a Space is free, and Business is only for when you sell. See /pricing for current plan details and fees.',
  /** Crew in one breath (owner 2026-12-14, ADR-2021): backing the work, pay what you want. */
  crew:
    'Crew is a way to back the people and the work behind Frequency, and it turns on donations and tips for your Space. You pick the amount, every amount gets the same Crew, and membership stays free either way.',
  // ── THE FREE-SPACE STORY (owner ruling 2026-12-14, "Support only, Spaces stay free", LIVE-3812) ─────────────
  // Members are always free and so is opening a Space; Crew is a way to back the work at any amount, never the
  // price of a Space. The older keys above (`lines`, `spine`, `ladder`, `paid`, `everyTool`, `crewSpace`, `crew`)
  // were rewritten to the same story on 2026-12-14 (LIVE-3815) and the editor templates still read them; these
  // keys are what the /pricing body and FAQ read.
  /** The spine in one breath, free-Space version. */
  spineFree:
    'Frequency is where your local community happens. People join free and open a Space free. Business sells. Frequency takes no fee on your own people beyond card processing, and one capped finder’s fee, once, on a customer it introduces.',
  /** The three lines, free-Space version. */
  linesFree: 'People join free and open a Space free. Business sells.',
  /** The plans in one line, free-Space version. */
  ladderFree:
    'Three cards. Member is free, always. Business sells. Collective partners. Crew is a way to back the work at any amount, and Network is there for one organization with locations.',
  /** The doors in one line, free-Space version (the /pricing body and FAQ). */
  everyToolFree:
    'Members are always free, and so is opening a Space. Every paid plan has every tool, Vera included: Business is where selling starts and the limits grow, and Collective links partner groups.',
  /** What a Space costs, for any surface that opens one. */
  spaceFree: 'Opening a Space is free, and Business is only for when you sell. See /pricing for current plan details and fees.',
  /** Crew in one breath, as support. */
  crewSupport:
    'Crew is a way to back the people and the work behind Frequency. You pick the amount, every amount gets the same Crew, and membership stays free either way.',
  /** Collective in one breath: separate groups that partner (the 2026-10-16 split; Network is the
   *  one-owner-with-locations plan). */
  collective:
    'Collective is for separate groups that partner: a hub that links partner Spaces, cross-listed Circles and Journeys, a shared calendar, and a custom domain included. Each partner keeps its own members and payouts.',
  /** Collective in one breath since Vera is on every paid plan (LIVE-3672): the /pricing FAQ reads this.
   *  (`collective` above stays as it is because the editable /pricing template reads it and its words are
   *  pinned by visual baselines; retire it with the next baseline recapture.) */
  collectiveNow:
    'Collective is for separate groups that partner: a hub that links partner Spaces, cross-listed Circles and Journeys, a shared calendar, and a custom domain included. Each partner keeps its own members and payouts.',
  /** Network in one breath: one organization, many locations. */
  network:
    'Network is for one organization with locations: one membership that works in every location, central admins who see the whole network, location leaders who run their own, one network calendar and home, and a roll-up report.',
  /** Keep the free Founding Member recognition distinct from the paid Founding Year offer. Current
   *  availability and terms belong on /pricing so this shared copy does not promise either. */
  founding:
    'Founding Member is free early-member recognition. Founding Year is a separate paid first-year offer with its own eligibility and terms. Check /pricing for current availability and terms. Creator Beta runs through March 31, 2027.',
  /** CARD PROCESSING (LIVE-913, docs/VALUE-LADDER.md §2). Stripe's processing fee is always passed
   *  through. No percentage or "no fee" claim belongs in shared prose without the card-processing
   *  qualification. Two fragments, not sentences, because the caveat belongs inside the claim it
   *  qualifies: `plusProcessing` follows a rate and `afterProcessing` follows a kept share.
   *  `node scripts/probes/launch-0-4-fees.mjs` fails any claim in scope that drops them. */
  plusProcessing: 'plus card processing',
  afterProcessing: 'after card processing',
} as const
