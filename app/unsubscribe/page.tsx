// One-click unsubscribe landing. No login required — that's the point.
// Token in the URL is the authorisation. On load, we immediately flip the
// preference off and show confirmation; the user doesn't need to click
// anything. (RFC 8058 mailbox providers require this no-click behaviour.)
//
// ⚠️ The three lines above are RETIRED (L2-01, 2026-09-05) and kept as the record of what went
// wrong. "On load" meant "on any HTTP GET", and corporate link scanners plus mail-client
// prefetchers GET every link in an email, so members were opted out without ever clicking. The
// RFC 8058 requirement the parenthesis cites is for the `List-Unsubscribe-Post` ONE-CLICK flow,
// where the mailbox provider POSTs to /api/unsubscribe; it never asked a landing PAGE to act on
// GET. So now: a GET of this page only verifies the token and shows a confirm button
// (confirm-unsubscribe.tsx), and `processUnsubscribe` runs solely from the server action the
// click invokes. This file must never import that action: the page render path is GET.

import { createAdminClient } from '@/lib/supabase/admin'
import { verifyUnsubscribeToken, verifySpaceUnsubscribeToken } from '@/lib/unsubscribe-tokens'
import { getContactPreferences, CONTACT_TOPICS } from '@/lib/comms/contact-preferences'
import type { NotificationCategory, NotificationTopic } from '@/lib/notification-preferences'
import { PreferenceCenter, type ContactTopicState } from './preference-center'
import { ConfirmUnsubscribe } from './confirm-unsubscribe'
import { ConfirmDraftUnsubscribe } from './confirm-draft-unsubscribe'
import { isDraftLink } from '@/lib/create-space/draft-io'
import { isFeatureDraftLink } from '@/lib/feature-builder/draft-io'
import { UnsubscribeFrame, ManageLink } from './card'
import { CREATOR_CALL_SPACE_SLUG } from '@/lib/events/creator-call'

// Token-authorised transactional landing (reached from an email link, never crawled). Already in
// robots.ts DISALLOW; this page-level noindex is defense-in-depth so the URL can never enter the index.
export const metadata = { robots: { index: false } }

const CATEGORY_LABELS: Record<string, string> = {
  dispatches: 'Dispatches',
  events:     'event reminders',
  mentions:   'mention notifications',
  comments:   'comment notifications',
  // A global broadcast mints its unsubscribe link under 'lifecycle' and the click also revokes
  // marketing consent (SCAN-728), so the label says what the member actually stops getting:
  // check-ins, leader notes, automations, nurture steps and newsletters (SCAN-734).
  lifecycle:  'updates and messages from Frequency and your leaders',
  matches:    'housing match alerts',
}

// `p`/`c` carry the GLOBAL member unsubscribe; `s`/`e` carry the per-Space unsubscribe (a Space
// emails contacts who may have no Frequency profile, so it is keyed on space + email, not profile +
// category). Both share `t` (the HMAC token).
// `d` carries a Create a Space draft's own signed link (LIVE-1968), or a quick builder draft's (SCAN-1368): no profile,
// no Space, the draft itself.
type SP = { p?: string; c?: string; s?: string; e?: string; t?: string; d?: string }

export default async function UnsubscribePage({
  searchParams,
}: {
  searchParams: Promise<SP>
}) {
  const { p, c, s, e, t, d } = await searchParams

  // A draft's reminders (LIVE-1968). GET only verifies the signature and shows a button; the write is the action.
  if (d) {
    if (!isDraftLink(d) && !isFeatureDraftLink(d)) {
      return <UnsubscribeFrame title="This link is invalid or expired." description="If you got here from an email, please reply to it and we'll help.">
        <ManageLink />
      </UnsubscribeFrame>
    }
    return <ConfirmDraftUnsubscribe token={d} quick={!isDraftLink(d)} />
  }

  // Per-Space preference center: instead of a one-shot hard unsubscribe, the token opens a
  // preference center where a contact can opt DOWN individual topics or unsubscribe from
  // everything. The global member preferences are untouched, so this never quiets Frequency
  // itself. (The RFC 8058 one-click POST at /api/unsubscribe still records the full space
  // suppression for the inbox "unsubscribe" button.)
  if (s || e) {
    if (!s || !e || !t || !verifySpaceUnsubscribeToken(s, e, t)) {
      return <UnsubscribeFrame title="This link is invalid or expired." description="If you got here from an email, please reply to it and we'll help.">
        <ManageLink />
      </UnsubscribeFrame>
    }

    const { name: spaceName, slug } = await loadSpaceName(s)
    // The root Frequency Space carries Daniel's founder outreach (owner ruling 2026-12-02): that is mail
    // from Frequency itself, so the page must not say it leaves Frequency untouched.
    const founder = slug === CREATOR_CALL_SPACE_SLUG
    const stored = await getContactPreferences(e, s)
    const initial: ContactTopicState[] = (CONTACT_TOPICS as readonly NotificationTopic[]).map((topic) => {
      const row = stored.find((r) => r.topic === topic && r.channel === 'email')
      return { topic, subscribed: row ? row.state === 'subscribed' : true }
    })

    return <UnsubscribeFrame
      title={founder ? 'Notes from Daniel at Frequency' : `Email from ${spaceName}`}
      description={founder ? "Choose what you'd like to keep. Turn everything off and you won't hear from us again." : "Choose what you'd like to keep. This only affects this one sender, not Frequency itself."}
    >
      <PreferenceCenter spaceId={s} email={e} token={t} spaceName={spaceName} initial={initial} founder={founder} />
      <ManageLink />
    </UnsubscribeFrame>
  }

  if (!p || !c || !t) {
    return <UnsubscribeFrame title="Missing unsubscribe details." description="This link looks incomplete. If you got here from an email, please reply to it and we'll help.">
      <ManageLink />
    </UnsubscribeFrame>
  }

  // GET only VERIFIES. The same HMAC check `processUnsubscribe` runs (a token is minted over
  // profileId + category, so an unknown category fails here too), but nothing is written: a bad
  // link gets the invalid layout, a good one gets a button. The write happens in the action.
  if (!verifyUnsubscribeToken(p, c as NotificationCategory, t)) {
    return <UnsubscribeFrame title="This link is invalid or expired." description="If you got here from an email, please reply to it and we'll help.">
      <ManageLink />
    </UnsubscribeFrame>
  }

  const label = CATEGORY_LABELS[c] ?? c

  return <ConfirmUnsubscribe profileId={p} category={c} token={t} label={label} />
}

// Best-effort Space name for the preference-center copy. Falls back to a neutral label
// so a missing/renamed Space never breaks the page. Admin client: this page has no login.
async function loadSpaceName(spaceId: string): Promise<{ name: string; slug: string | null }> {
  try {
    const admin = createAdminClient()
    const { data } = await admin.from('spaces').select('name, slug').eq('id', spaceId).maybeSingle()
    const row = data as { name?: string; slug?: string } | null
    const name = row?.name
    return { name: name && name.trim().length ? name.trim() : 'this space', slug: row?.slug ?? null }
  } catch {
    return { name: 'this space', slug: null }
  }
}

// ── Layout helpers ─────────────────────────────────────────────────────
// `UnsubscribeFrame`, `Body` and `ManageLink` live in ./card.tsx now, shared with the client confirm step.
