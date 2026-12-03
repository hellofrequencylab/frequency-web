// Canonical feature-key registry — the shared vocabulary that ties code areas to
// help articles. Article front-matter `featureKeys` (see docs/HELP-CENTER.md) MUST
// use keys from this list; the coverage tool (scripts/help-coverage.mts) reports
// which keys have a published article and flags any article key that isn't here.
//
// This is the "what is everything?" measure that the living-docs loop builds on
// (docs/SUPPORT-SYSTEM.md, ADR-067). Add a key here when you ship a documentable
// member- or operator-facing feature.

export type FeatureArea =
  | 'community' // the group hierarchy and belonging
  | 'discovery' // finding people, groups, and gatherings
  | 'content' // feeds, posts, broadcasts, practices
  | 'comms' // messages, notifications, friends
  | 'engagement' // gamification: zaps, gems, ranks, store
  | 'account' // profile, settings, onboarding
  | 'membership' // the Vault / paid membership
  | 'safety' // moderation, blocking
  | 'operator' // staff/host tooling (admin, crm, marketing)

export interface FeatureKey {
  /** Canonical key used in article front-matter `featureKeys`. */
  key: string
  /** Human-readable label for reports + UI. */
  label: string
  area: FeatureArea
  /** Representative route(s) this feature documents (for the drift signal). */
  routes: string[]
  /** Actual non-route implementations whose edits affect these help articles. */
  sourcePrefixes?: string[]
  /** Core member-facing feature — should have a published, member-voice article. */
  core: boolean
}

export const FEATURE_KEYS: FeatureKey[] = [
  // ── Community ───────────────────────────────────────────────────────────────
  { key: 'circles', label: 'Circles', area: 'community', routes: ['/circles'], core: true },
  { key: 'memberships', label: 'Joining & leaving circles', area: 'community', routes: ['/circles'], core: true },
  { key: 'hubs', label: 'Hubs', area: 'community', routes: ['/spaces'], core: true },
  { key: 'nexuses', label: 'Nexuses', area: 'community', routes: ['/spaces'], core: false },
  { key: 'channels', label: 'Channels', area: 'community', routes: ['/channels'], core: true },
  { key: 'community', label: 'Community basics', area: 'community', routes: ['/feed'], core: true },

  // ── Discovery ───────────────────────────────────────────────────────────────
  { key: 'people', label: 'People directory', area: 'discovery', routes: ['/people'], core: true },
  { key: 'search', label: 'Search', area: 'discovery', routes: ['/search'], core: true },
  { key: 'events', label: 'Events & RSVPs', area: 'discovery', routes: ['/events', '/post-your-event', '/start-a-series'], core: true },
  { key: 'marketplace', label: 'Classifieds', area: 'discovery', routes: ['/classifieds'], core: true },

  // ── Content ─────────────────────────────────────────────────────────────────
  { key: 'feed', label: 'The feed', area: 'content', routes: ['/feed'], core: true },
  { key: 'posts', label: 'Posts, reactions & comments', area: 'content', routes: ['/feed'], core: true },
  { key: 'broadcast', label: 'Dispatches', area: 'content', routes: ['/nearby'], core: true },
  { key: 'practices', label: 'Practices', area: 'content', routes: ['/practices'], core: true },

  // ── Comms ───────────────────────────────────────────────────────────────────
  { key: 'messages', label: 'Direct messages & rooms', area: 'comms', routes: ['/messages'], core: true },
  // 2026-09-05 (scan2 L4-05): /notifications has no page (only actions.ts); the member-facing
  // notification settings live under /settings/notifications, so both prefixes are listed.
  { key: 'notifications', label: 'Notifications', area: 'comms', routes: ['/notifications', '/inbox', '/settings/notifications'], core: true },
  { key: 'friends', label: 'Friends', area: 'comms', routes: ['/friends'], core: true },

  // ── Engagement (gamification) ────────────────────────────────────────────────
  { key: 'gamification', label: 'Gamification overview', area: 'engagement', routes: ['/settings'], core: true },
  { key: 'zaps', label: 'Zaps', area: 'engagement', routes: ['/settings'], core: true },
  { key: 'gems', label: 'Gems', area: 'engagement', routes: ['/settings'], core: true },
  { key: 'ranks', label: 'Season ranks', area: 'engagement', routes: ['/settings'], core: true },
  { key: 'store', label: 'Vault Store & redemptions', area: 'engagement', routes: ['/settings'], core: false },
  { key: 'codes', label: 'QR codes & check-ins', area: 'engagement', routes: ['/codes', '/n', '/admin/qr'], core: true },

  // ── Account ─────────────────────────────────────────────────────────────────
  { key: 'account', label: 'Account & profile', area: 'account', routes: ['/settings'], core: true },
  { key: 'settings', label: 'Settings & preferences', area: 'account', routes: ['/settings'], core: true },
  { key: 'onboarding', label: 'Getting started / onboarding', area: 'account', routes: ['/feed'], core: true },

  // ── Membership ──────────────────────────────────────────────────────────────
  // 2026-09-05 (scan2 L4-05): '/vault' matched no file under app/ (there is no such route); the
  // membership surface is /upgrade. feature-keys.test.ts fails any route prefix with no app/ file.
  { key: 'vault', label: 'The Vault (membership)', area: 'membership', routes: ['/upgrade'], core: true },

  // ── Added 2026-08-10 (ADR-970). These ten keys were already in use by PUBLISHED
  //    articles and simply had no registry row, so `pnpm help:coverage` reported them as
  //    "featureKeys not in the registry" — the article existed and the key it declared did
  //    not resolve. Every route below was verified to exist before it was written down;
  //    `location` and `resonance` have no route of their own and point at the surfaces that
  //    actually own them (the Connections settings section). Names follow docs/NAMING.md.
  //    2026-09-05 (scan2 L4-05): routes are PREFIXES for the drift signal (lib/help/drift.ts
  //    affectedFeatureKeys matches a changed file's route equal to or beneath them). /hubs and
  //    /nexuses have no index page by design; their [slug] pages and admin-actions.ts sit beneath
  //    the prefix, and app/(main)/settings/connections/ holds the location + resonance section, so
  //    those four rows are correct as written and were re-verified rather than repointed.
  { key: 'on-air', label: 'On Air sessions', area: 'content', routes: ['/on-air'], core: true },
  { key: 'journeys', label: 'Journeys', area: 'content', routes: ['/journeys'], core: true },
  { key: 'challenges', label: 'Season challenges', area: 'engagement', routes: ['/crew/challenges'], core: true },
  { key: 'achievements', label: 'Achievements', area: 'engagement', routes: ['/crew'], core: true },
  { key: 'leaderboard', label: 'Leaderboard', area: 'engagement', routes: ['/crew/leaderboard'], core: true },
  { key: 'profile', label: 'Your profile', area: 'account', routes: ['/profile', '/settings/profile'], core: true },
  { key: 'connections', label: 'Connections', area: 'comms', routes: ['/connections'], core: true },
  { key: 'location', label: 'Your location', area: 'account', routes: ['/settings/connections'], sourcePrefixes: ['components/frequency/members/settings/connection-panes.tsx', 'components/frequency/members/settings/settings-body.tsx', 'components/settings/connection-prefs-form.tsx', 'components/settings/live-location-toggle.tsx', 'components/settings/feed-radius-slider.tsx'], core: true },
  { key: 'resonance', label: 'Resonance matching', area: 'discovery', routes: ['/settings/connections'], sourcePrefixes: ['components/frequency/members/settings/connection-panes.tsx', 'components/frequency/members/settings/settings-body.tsx', 'components/settings/resonance-matching-toggle.tsx', 'components/settings/match-prefs-form.tsx'], core: true },
  //    2026-09-15 (LIVE-305): `billing` is the money a Space PAYS Frequency (plan, card, invoices, a cash
  //    agreement), and every surface for that sits under /spaces/[slug]/settings/billing. Its prefix
  //    was the bare '/spaces', which made EVERY Space page change flag plans-and-pricing.md and
  //    billing.md, including the Get paid page, whose subject is money coming IN (the 2026-09-10 audit
  //    watched the drift bot do exactly that). Money received has its own key now: `payouts`, below.
  { key: 'billing', label: 'Plans and billing (Space)', area: 'operator', routes: ['/spaces/[slug]/settings/billing'], core: false },

  // ── Safety ──────────────────────────────────────────────────────────────────
  { key: 'moderation', label: 'Reporting & moderation', area: 'safety', routes: ['/feed'], core: true },
  { key: 'blocking', label: 'Blocking', area: 'safety', routes: ['/settings'], core: true },

  // ── Operator (staff / host tooling) ──────────────────────────────────────────
  { key: 'crew', label: 'Crew tasks', area: 'operator', routes: ['/crew'], core: false },
  { key: 'crm', label: 'CRM / contacts', area: 'operator', routes: ['/admin/growth'], core: false },
  { key: 'profiles', label: 'Profile Creator (network intake)', area: 'operator', routes: ['/connections'], core: false },
  { key: 'marketing', label: 'Marketing console', area: 'operator', routes: ['/admin/growth'], core: false },
  { key: 'outreach', label: 'Outreach', area: 'operator', routes: ['/outreach'], core: false },
  { key: 'partners', label: 'Partners', area: 'operator', routes: ['/partners'], core: false },
  { key: 'pages', label: 'Page editor', area: 'operator', routes: ['/pages'], core: false },
  // Payouts (LIVE-305): the money a Space RECEIVES, the opposite direction from `billing`. Its two
  // surfaces are the Space's Get paid page (app/(main)/spaces/[slug]/settings/payments, ADR-1313) and the
  // personal Receive payments card on /settings/billing (the Stripe Connect return lands there, and it
  // is where the owner's one payout account is managed). `core: true` on purpose: check:help --strict
  // fails on an undocumented core key, so content/help/spaces/get-paid.md is now DEMANDED by a gate
  // rather than tolerated by one. The dynamic segment is written literally because lib/help/drift.ts
  // fileToRoute keeps `[slug]` verbatim, so the prefix matches the real files under app/ and nothing
  // else (feature-keys.test.ts proves the match against the walked tree).
  { key: 'payouts', label: 'Get paid (Space payouts)', area: 'operator', routes: ['/spaces/[slug]/settings/payments', '/settings/billing'], core: true },
  // 2026-10-12: three Space keys for content/help/spaces/your-website.md, collective.md and email-domain.md.
  // Dynamic segments are literal, as above. `website` covers the hosted site (and its /admin/editor view,
  // the website editor), the /sites/<slug> fallback address, and the Manage layout actions that publish
  // the site and connect its domain. `collective` covers the network home, the reach page that carries
  // the private Collective report, the Partners tab, the cross-listing settings, and a Network's Chapters area (LIVE-764, LIVE-765, LIVE-766, SCAN-982, SCAN-983).
  // `space-email` is the Space Email surface, where the owner sets up a sender on their own domain.
  { key: 'website', label: 'Space website', area: 'operator', routes: ['/hosted/[host]', '/sites/[slug]', '/spaces/[slug]/manage/layout'], core: false },
  { key: 'collective', label: 'Collective network', area: 'operator', routes: ['/spaces/[slug]/network', '/spaces/[slug]/partners', '/spaces/[slug]/settings/reach', '/spaces/[slug]/settings/cross-listing', '/spaces/[slug]/settings/chapters'], core: false },
  { key: 'space-email', label: 'Space email and sender domain', area: 'operator', routes: ['/spaces/[slug]/settings/email'], core: false },
  // 2026-11-18 (help center rework): four keys for articles that had no key to stand on. Every route
  // prefix was checked against a real file under app/ (feature-keys.test.ts walks the tree). `themes`
  // has no route for the picker itself (it sits on the console's Profile & Settings tab), so the form
  // that draws it is a source prefix. `support` is the member Help page and the launcher that opens it;
  // the public help center under /help is the articles themselves, so it is not a prefix here (every
  // help page edit would flag one article).
  { key: 'create-space', label: 'Create a Space', area: 'operator', routes: ['/spaces/new', '/create-a-space', '/launch-your-business'], core: false },
  { key: 'spotlight', label: 'Spotlight link page', area: 'account', routes: ['/settings/profile/spotlight', '/spaces/[slug]/manage/spotlight', '/spotlight/[handle]', '/spaces/[slug]/spotlight'], core: false },
  { key: 'themes', label: 'Themes', area: 'operator', routes: ['/themes'], sourcePrefixes: ['components/spaces/space-branding-form.tsx', 'lib/theme/site-style.ts'], core: false },
  { key: 'support', label: 'Help and support', area: 'account', routes: ['/support'], sourcePrefixes: ['components/vera/vera-launcher.tsx', 'components/support'], core: false },
]

/** Fast membership check for the coverage tool + any future validation. */
export const FEATURE_KEY_SET: ReadonlySet<string> = new Set(FEATURE_KEYS.map((f) => f.key))
