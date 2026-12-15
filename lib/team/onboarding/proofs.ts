import 'server-only'
import { createAdminClient } from '@/lib/supabase/admin'
import { upgradeLayout } from '@/lib/entity-blocks/node-tree'
import { previewLinks } from '@/lib/spotlight/preview-target'
import { readSpaceEmailStyle } from '@/lib/spaces/email-colors'
import { readDelivery } from '@/lib/commerce/delivery'

// TEAM ONBOARDING, the proofs: how an Auto task is checked off. Each proof is one narrow read of what the
// teammate made, mostly inside their own sandbox Space, and answers in a plain sentence when it is not there
// yet. A proof only ever reads; passing one is recorded by the Journey engine's own lesson progress.
//
// A PROOF IS ONLY HERE WHEN THE TABLE IT READS IS KNOWN. An Auto task whose result this file cannot see in a
// real table has no proof, and the check-off falls back to a tick (hasProof is false), because a guessed read
// that never passes would leave someone stuck on a task they finished. The Auto tasks with no proof yet:
//   L2.9 tips: a reading task ("read how Vera writes tips"). It makes nothing, so it stays a tick on purpose.
// Add one by grounding it in a table and deleting its line above. Where a feature left no row of its own
// (a dry run, a delete, a sign-in link, a refusal), its action writes one admin_audit_log row and the proof
// counts that row by the teammate's own actor id (LIVE-3846).

interface ProofContext {
  db: ReturnType<typeof createAdminClient>
  profileId: string
  /** The teammate's sandbox Space id; null before task A7. */
  sandbox: string | null
}

/** A proof answers null when the work is there, or the sentence that says what is missing. */
type Proof = (c: ProofContext) => Promise<string | null>

const HEAD = { count: 'exact', head: true } as const
const NO_SANDBOX = 'Make your sandbox first. That is task A7.'

/** Rows a head-count query matched (0 on an error, so a failed read never passes a proof). */
async function n(query: PromiseLike<{ count: number | null }>): Promise<number> {
  return (await query).count ?? 0
}

/** Wrap a proof that reads the sandbox: with no sandbox it says so instead of reading. */
function inSandbox(proof: (c: ProofContext & { sandbox: string }) => Promise<string | null>): Proof {
  return (c) => (c.sandbox ? proof({ ...c, sandbox: c.sandbox }) : Promise.resolve(NO_SANDBOX))
}

async function ids(query: PromiseLike<{ data: { id: string }[] | null }>): Promise<string[]> {
  return ((await query).data ?? []).map((r) => r.id)
}
const sandboxEvents = (c: ProofContext & { sandbox: string }) =>
  ids(c.db.from('events').select('id').or(`space_id.eq.${c.sandbox},host_space_id.eq.${c.sandbox}`).limit(200))
const sandboxCircles = (c: ProofContext & { sandbox: string }) => ids(c.db.from('circles').select('id').eq('space_id', c.sandbox).limit(200))
const sandboxJourneys = (c: ProofContext & { sandbox: string }) => ids(c.db.from('journey_plans').select('id').eq('space_id', c.sandbox).limit(200))

/** Audit rows the teammate wrote for one action key (lib/admin/audit.ts). */
const audited = (c: ProofContext, action: string) => n(c.db.from('admin_audit_log').select('id', HEAD).eq('actor_id', c.profileId).eq('action', action))

/** A to-do assigned to the teammate and finished (A9 and L8.12 read the same thing). */
const finishedTodo: Proof = async (c) =>
  (await n(c.db.from('crm_tasks').select('id', HEAD).eq('assignee_profile_id', c.profileId).not('completed_at', 'is', null))) > 0
    ? null
    : 'No finished to-do assigned to you yet.'

const suppressed: Proof = inSandbox(async (c) =>
  (await n(c.db.from('email_suppressions').select('id', HEAD).eq('space_id', c.sandbox))) > 0 ? null : 'No address is on your sandbox suppression list yet.',
)

/** Blocks on a personal Spotlight layout, live or still in draft (profiles.meta.spotlight). */
function spotlightBlocks(meta: unknown): number {
  const node = (v: unknown, k: string): unknown => (v && typeof v === 'object' ? (v as Record<string, unknown>)[k] : undefined)
  const count = (layout: unknown) => {
    const blocks = node(layout, 'blocks')
    return Array.isArray(blocks) ? blocks.length : 0
  }
  const spotlight = node(meta, 'spotlight')
  return Math.max(count(node(spotlight, 'layout')), count(node(node(spotlight, 'draft'), 'layout')))
}

const PROOFS: Record<string, Proof> = {
  // ── Track A ──
  A1: async (c) => {
    const { data } = await c.db.from('team_profiles').select('answers').eq('profile_id', c.profileId).maybeSingle()
    const answers = (data as { answers: unknown } | null)?.answers
    const filled = answers && typeof answers === 'object' ? Object.values(answers).filter((v) => typeof v === 'string' && v.trim()).length : 0
    return filled > 0 ? null : 'Your team profile has no saved answers yet.'
  },
  A5: async (c) => {
    const [devices, browsers] = await Promise.all([
      n(c.db.from('push_devices').select('id', HEAD).eq('profile_id', c.profileId)),
      n(c.db.from('push_subscriptions').select('id', HEAD).eq('profile_id', c.profileId)),
    ])
    return devices + browsers > 0 ? null : 'Push is not on for any of your devices yet.'
  },
  A7: async (c) => (c.sandbox ? null : 'You have not made your sandbox yet.'),
  A8: async (c) => {
    const [direct, rooms] = await Promise.all([
      n(c.db.from('messages').select('id', HEAD).eq('sender_id', c.profileId)),
      n(c.db.from('room_messages').select('id', HEAD).eq('author_id', c.profileId)),
    ])
    return direct + rooms > 0 ? null : 'You have not sent a message yet.'
  },
  A9: finishedTodo,

  // ── Track B ──
  B3: async (c) => {
    const { data } = await c.db.from('profiles').select('avatar_url, home_label').eq('id', c.profileId).maybeSingle()
    const p = data as { avatar_url: string | null; home_label: string | null } | null
    if (!p?.avatar_url) return 'Your profile has no photo yet.'
    return p.home_label ? null : 'Your profile has no home town yet.'
  },
  B4: async (c) => {
    const { data } = await c.db.from('profiles').select('meta').eq('id', c.profileId).maybeSingle()
    const blocks = spotlightBlocks((data as { meta: unknown } | null)?.meta)
    return blocks >= 3 ? null : `Your Spotlight has ${blocks} of 3 blocks.`
  },
  B5: inSandbox(async (c) => {
    const events = await sandboxEvents(c)
    if (!events.length) return 'Your sandbox has no event to RSVP to.'
    return (await n(c.db.from('event_rsvps').select('id', HEAD).eq('profile_id', c.profileId).in('event_id', events))) > 0
      ? null
      : 'No RSVP from you on a sandbox event yet.'
  }),
  B6: inSandbox(async (c) => {
    const events = await sandboxEvents(c)
    if (!events.length) return 'Your sandbox has no event to check in to.'
    return (await n(c.db.from('event_rsvps').select('id', HEAD).eq('profile_id', c.profileId).in('event_id', events).not('attended_at', 'is', null))) > 0
      ? null
      : 'You are not checked in to a sandbox event yet.'
  }),
  B7: inSandbox(async (c) => {
    const circles = await sandboxCircles(c)
    if (!circles.length) return 'Your sandbox has no Circle to join.'
    if ((await n(c.db.from('memberships').select('id', HEAD).eq('profile_id', c.profileId).in('circle_id', circles))) === 0) return 'You have not joined a sandbox Circle yet.'
    return (await n(c.db.from('posts').select('id', HEAD).eq('author_id', c.profileId).in('scope_circle_id', circles))) > 0
      ? null
      : 'You joined the Circle. Now post on its board.'
  }),
  B8: inSandbox(async (c) => {
    const plans = await sandboxJourneys(c)
    if (!plans.length) return 'Your sandbox has no Journey yet.'
    return (await n(c.db.from('journey_lesson_progress').select('id', HEAD).eq('profile_id', c.profileId).in('plan_id', plans))) > 0
      ? null
      : 'No finished lesson in a sandbox Journey yet.'
  }),
  B9: async (c) =>
    (await n(c.db.from('practice_logs').select('id', HEAD).eq('profile_id', c.profileId))) > 0 ? null : 'No practice logged yet.',
  B10: async (c) =>
    (await n(c.db.from('challenge_progress').select('id', HEAD).eq('profile_id', c.profileId).not('completed_at', 'is', null))) > 0
      ? null
      : 'No finished challenge yet.',
  B12: async (c) =>
    (await n(c.db.from('room_messages').select('id', HEAD).eq('author_id', c.profileId))) > 0 ? null : 'You have not posted in a room yet.',
  B14: async (c) =>
    (await n(c.db.from('friendships').select('id', HEAD).eq('status', 'accepted').or(`user_a_id.eq.${c.profileId},user_b_id.eq.${c.profileId}`))) > 0
      ? null
      : 'No accepted friend yet. Your buddy has to accept the request.',
  B17: async (c) => {
    const turns = await n(c.db.from('ai_usage').select('id', HEAD).eq('profile_id', c.profileId).eq('feature', 'vera-chat'))
    return turns >= 3 ? null : `You have asked Vera ${turns} of 3 questions.`
  },
  B19: async (c) => {
    const { data } = await c.db.from('spaces').select('id').eq('slug', 'hq').maybeSingle()
    const hq = (data as { id: string } | null)?.id
    if (!hq) return 'The hq Space could not be found.'
    return (await n(c.db.from('space_follows').select('id', HEAD).eq('follower_profile_id', c.profileId).eq('space_id', hq))) > 0 ? null : 'You do not follow hq yet.'
  },
  B21: async (c) => ((await n(c.db.from('reports').select('id', HEAD).eq('reporter_id', c.profileId))) > 0 ? null : 'You have not filed a report yet.'),

  // ── Track C ──
  C3: inSandbox(async (c) => {
    const { data } = await c.db.from('spaces').select('name, tagline, cover_image_url, about').eq('id', c.sandbox).maybeSingle()
    const s = data as { name: string | null; tagline: string | null; cover_image_url: string | null; about: string | null } | null
    const missing = [!s?.name && 'a name', !s?.tagline && 'a tagline', !s?.cover_image_url && 'a cover', !s?.about && 'an about'].filter(Boolean)
    return missing.length ? `Your sandbox page still needs ${missing.join(', ')}.` : null
  }),
  C4: inSandbox(async (c) => {
    const { data } = await c.db.from('spaces').select('preferences').eq('id', c.sandbox).maybeSingle()
    const prefs = (data as { preferences: unknown } | null)?.preferences
    const spotlight = prefs && typeof prefs === 'object' ? (prefs as Record<string, unknown>).spotlight : null
    const layout = spotlight && typeof spotlight === 'object' ? (spotlight as Record<string, unknown>).layout : null
    const links = previewLinks(upgradeLayout(layout)).length
    return links >= 3 ? null : `Your sandbox Spotlight has ${links} of 3 links.`
  }),
  C5: inSandbox(async (c) => {
    const [capped, series] = await Promise.all([
      n(c.db.from('events').select('id', HEAD).eq('space_id', c.sandbox).not('capacity', 'is', null)),
      n(c.db.from('events').select('id', HEAD).eq('space_id', c.sandbox).not('recurrence_rule', 'is', null)),
    ])
    if (!capped) return 'No sandbox event with a capacity yet.'
    return series ? null : 'No weekly series in your sandbox yet.'
  }),
  C6: inSandbox(async (c) => {
    const events = await sandboxEvents(c)
    if (!events.length) return 'Your sandbox has no event yet.'
    if ((await n(c.db.from('event_rsvps').select('id', HEAD).eq('attended_by', c.profileId).in('event_id', events))) === 0) return 'You have not checked anyone in by hand yet.'
    return (await n(c.db.from('event_dispatches').select('id', HEAD).eq('author_id', c.profileId).in('event_id', events))) > 0
      ? null
      : 'The check-in is there. Now send the follow-up.'
  }),
  C7: async (c) =>
    (await n(c.db.from('event_intake').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'No draft event from a scanned flyer yet.',
  C8: inSandbox(async (c) => {
    const circles = await sandboxCircles(c)
    if (!circles.length) return 'Your sandbox has no Circle yet.'
    return (await n(c.db.from('memberships').select('id', HEAD).in('circle_id', circles).neq('profile_id', c.profileId).not('volunteer_role', 'is', null))) > 0
      ? null
      : 'Your sandbox Circle has no Host besides you yet.'
  }),
  C9: inSandbox(async (c) =>
    (await n(c.db.from('circles').select('id', HEAD).eq('space_id', c.sandbox).not('origin_template_id', 'is', null))) > 0
      ? null
      : 'No sandbox Circle started from a template yet.',
  ),
  C10: inSandbox(async (c) => {
    const plans = await sandboxJourneys(c)
    if (!plans.length) return 'Your sandbox has no Journey yet.'
    const blocks = await n(c.db.from('journey_plan_items').select('id', HEAD).in('plan_id', plans).not('block_type', 'in', '(phase,module)'))
    return blocks >= 3 ? null : `Your sandbox Journey has ${blocks} of 3 lessons.`
  }),
  C11: async (c) =>
    (await n(c.db.from('practices').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'You have not made a practice yet.',
  C12: inSandbox(async (c) =>
    (await n(c.db.from('space_calendar_entries').select('id', HEAD).eq('space_id', c.sandbox).eq('kind', 'pencil').is('removed_at', null))) > 0
      ? null
      : 'No Pencil on your sandbox calendar yet.',
  ),
  C13: inSandbox(async (c) => {
    const [projects, todos, done] = await Promise.all([
      n(c.db.from('space_plans').select('id', HEAD).eq('space_id', c.sandbox)),
      n(c.db.from('crm_tasks').select('id', HEAD).eq('space_id', c.sandbox)),
      n(c.db.from('crm_tasks').select('id', HEAD).eq('space_id', c.sandbox).not('completed_at', 'is', null)),
    ])
    if (!projects) return 'No project in your sandbox yet.'
    if (todos < 3) return `Your sandbox has ${todos} of 3 to-dos.`
    return done ? null : 'Finish one of the to-dos.'
  }),
  C14: inSandbox(async (c) => {
    const contacts = await n(c.db.from('contacts').select('id', HEAD).eq('space_id', c.sandbox))
    return contacts >= 13 ? null : `Your sandbox has ${contacts} of 13 contacts.`
  }),
  C15: inSandbox(async (c) =>
    (await n(c.db.from('campaigns').select('id', HEAD).eq('space_id', c.sandbox).not('sent_at', 'is', null))) > 0 ? null : 'No sent campaign in your sandbox yet.',
  ),
  C16: inSandbox(async (c) => {
    const [rules, sequences] = await Promise.all([
      n(c.db.from('space_automation_rules').select('id', HEAD).eq('space_id', c.sandbox).eq('enabled', true)),
      n(c.db.from('space_drip_sequences').select('id', HEAD).eq('space_id', c.sandbox).eq('enabled', true)),
    ])
    return rules + sequences > 0 ? null : 'No automation is switched on in your sandbox yet.'
  }),
  C17: inSandbox(async (c) => {
    if ((await n(c.db.from('space_service_types').select('id', HEAD).eq('space_id', c.sandbox).eq('duration_minutes', 30))) === 0) return 'No 30-minute service in your sandbox yet.'
    return (await n(c.db.from('space_bookings').select('id', HEAD).eq('space_id', c.sandbox))) > 0 ? null : 'The service is there. Now book it from the guest view.'
  }),
  C18: inSandbox(async (c) => {
    const [tiers, products, memberships] = await Promise.all([
      n(c.db.from('space_ticket_tiers').select('id', HEAD).eq('space_id', c.sandbox)),
      n(c.db.from('commerce_products').select('id', HEAD).eq('owner_space_id', c.sandbox)),
      n(c.db.from('space_membership_tiers').select('id', HEAD).eq('space_id', c.sandbox)),
    ])
    const missing = [!tiers && 'a ticket tier', !products && 'a product', !memberships && 'a membership tier'].filter(Boolean)
    return missing.length ? `Still to draft: ${missing.join(', ')}.` : null
  }),
  C19: inSandbox(async (c) =>
    (await n(c.db.from('pages').select('id', HEAD).eq('space_id', c.sandbox))) > 0 ? null : 'Your sandbox website has no page yet.',
  ),
  C20: inSandbox(async (c) =>
    (await n(c.db.from('qr_codes').select('id', HEAD).eq('space_id', c.sandbox))) > 0 ? null : 'No code in your sandbox yet.',
  ),
  C21: inSandbox(async (c) => {
    const [invites, seats] = await Promise.all([
      n(c.db.from('space_invites').select('id', HEAD).eq('space_id', c.sandbox).eq('invited_by', c.profileId)),
      n(c.db.from('space_members').select('id', HEAD).eq('space_id', c.sandbox).neq('profile_id', c.profileId)),
    ])
    return invites + seats > 0 ? null : 'You have not given anyone a seat on your sandbox team yet.'
  }),
  C22: inSandbox(async (c) => {
    const images = await n(c.db.from('library_assets').select('id', HEAD).eq('space_id', c.sandbox))
    return images >= 3 ? null : `Your sandbox image library has ${images} of 3 images.`
  }),

  // ── Layers ──
  'L1.1': async (c) =>
    (await n(c.db.from('training_paths').select('id', HEAD).eq('profile_id', c.profileId).not('completed_at', 'is', null))) > 0
      ? null
      : 'Host Training is not finished yet.',
  // The seeded question lives in a sandbox conversation; an outbound message by the teammate is the answer.
  'L1.2': inSandbox(async (c) => {
    const threads = await ids(c.db.from('comms_conversations').select('id').eq('space_id', c.sandbox).limit(200))
    if (!threads.length) return 'Your sandbox has no question in the Lead inbox yet.'
    return (await n(c.db.from('comms_messages').select('id', HEAD).eq('author_id', c.profileId).eq('direction', 'outbound').in('conversation_id', threads))) > 0
      ? null
      : 'You have not answered the sandbox question in the Lead inbox yet.'
  }),
  'L1.3': inSandbox(async (c) => {
    const circles = await sandboxCircles(c)
    if (!circles.length) return 'Your sandbox has no Circle yet.'
    return (await n(c.db.from('memberships').select('id', HEAD).in('circle_id', circles).neq('profile_id', c.profileId).not('volunteer_role', 'is', null))) > 0
      ? null
      : 'Nobody else holds a role in your sandbox Circle yet.'
  }),
  'L1.4': inSandbox(async (c) => {
    const events = await sandboxEvents(c)
    if (!events.length) return 'Your sandbox has no event yet.'
    const [checkedIn, sent, posted] = await Promise.all([
      n(c.db.from('event_rsvps').select('id', HEAD).in('event_id', events).not('attended_at', 'is', null)),
      n(c.db.from('event_dispatches').select('id', HEAD).eq('author_id', c.profileId).in('event_id', events)),
      n(c.db.from('event_posts').select('id', HEAD).eq('profile_id', c.profileId).in('event_id', events)),
    ])
    const missing = [!checkedIn && 'a check-in', !sent && 'a reminder or follow-up', !posted && 'a thank-you post'].filter(Boolean)
    return missing.length ? `Your sandbox event still needs ${missing.join(', ')}.` : null
  }),
  'L1.5': async (c) => ((await n(c.db.from('dispatches').select('id', HEAD).eq('author_id', c.profileId))) > 0 ? null : 'You have not sent a Dispatch yet.'),
  'L1.7': async (c) =>
    (await n(c.db.from('crew_completions').select('id', HEAD).eq('profile_id', c.profileId))) > 0 ? null : 'No completed Crew task yet.',
  'L1.8': async (c) =>
    (await n(c.db.from('reports').select('id', HEAD).eq('reviewed_by', c.profileId))) > 0 ? null : 'You have not resolved a report yet.',
  'L1.10': async (c) => ((await audited(c, 'import.dry_run')) > 0 ? null : 'You have not run a dry run of the chat import yet.'),
  'L1.11': inSandbox(async (c) =>
    (await n(c.db.from('events').select('id', HEAD).or(`space_id.eq.${c.sandbox},host_space_id.eq.${c.sandbox}`).not('claimed_at', 'is', null))) > 0
      ? null
      : 'No claimed listing in your sandbox yet.',
  ),
  'L2.2': inSandbox(async (c) =>
    (await n(c.db.from('space_programs').select('id', HEAD).eq('space_id', c.sandbox))) > 0 ? null : 'No Program in your sandbox yet.',
  ),
  'L2.3': async (c) => ((await n(c.db.from('journey_runs').select('id', HEAD).eq('host_id', c.profileId))) > 0 ? null : 'You have not started a run yet.'),
  'L2.4': inSandbox(async (c) =>
    (await n(c.db.from('journey_plans').select('id', HEAD).eq('space_id', c.sandbox).gt('drip_interval_days', 0))) > 0
      ? null
      : 'No sandbox Journey has a drip set yet.',
  ),
  'L2.5': inSandbox(async (c) =>
    (await n(c.db.from('journey_plans').select('id', HEAD).eq('space_id', c.sandbox).not('vera_review', 'is', null))) > 0
      ? null
      : 'No Vera review on a sandbox Journey yet.',
  ),
  'L2.6': inSandbox(async (c) =>
    (await n(c.db.from('journey_plans').select('id', HEAD).eq('space_id', c.sandbox).not('fork_of', 'is', null))) > 0 ? null : 'No remixed Journey in your sandbox yet.',
  ),
  'L2.11': async (c) => {
    const { data } = await c.db.from('journey_plans').select('id').eq('slug', 'launch-101').maybeSingle()
    const plan = (data as { id: string } | null)?.id
    if (!plan) return 'Launch 101 could not be found.'
    return (await n(c.db.from('journey_lesson_progress').select('id', HEAD).eq('profile_id', c.profileId).eq('plan_id', plan))) > 0
      ? null
      : 'No finished lesson in Launch 101 yet.'
  },
  'L2.12': inSandbox(async (c) => {
    const plans = await sandboxJourneys(c)
    if (!plans.length) return 'Your sandbox has no Journey yet.'
    return (await n(c.db.from('journey_enrollments').select('id', HEAD).eq('profile_id', c.profileId).in('plan_id', plans).not('completed_at', 'is', null))) > 0
      ? null
      : 'Your sandbox Journey is not finished yet.'
  }),
  'L2.8': async (c) => {
    if (!(await audited(c, 'content.challenge.create'))) return 'You have not added a practice challenge yet.'
    return (await audited(c, 'content.challenge.delete')) > 0 ? null : 'The challenge is there. Now delete it.'
  },
  'L3.2': inSandbox(async (c) =>
    (await n(c.db.from('crm_deals').select('id', HEAD).eq('space_id', c.sandbox).eq('status', 'won'))) > 0 ? null : 'No won Deal in your sandbox yet.',
  ),
  'L3.3': inSandbox(async (c) => {
    const [drafts, notes] = await Promise.all([
      n(c.db.from('crm_deals').select('id', HEAD).eq('space_id', c.sandbox).not('vera_draft', 'is', null)),
      n(c.db.from('crm_activities').select('id', HEAD).eq('space_id', c.sandbox).eq('created_by', c.profileId).not('deal_id', 'is', null)),
    ])
    return drafts + notes > 0 ? null : 'No saved note or draft on a sandbox Deal yet.'
  }),
  'L3.4': inSandbox(async (c) =>
    (await n(c.db.from('space_plans').select('id', HEAD).eq('space_id', c.sandbox).not('deal_id', 'is', null))) > 0
      ? null
      : 'No client plan made from a sandbox Deal yet.',
  ),
  'L3.5': inSandbox(async (c) => {
    const threads = await ids(c.db.from('comms_conversations').select('id').eq('space_id', c.sandbox).limit(200))
    if (!threads.length) return 'Your sandbox has no conversation to reply to.'
    return (await n(c.db.from('comms_messages').select('id', HEAD).eq('author_id', c.profileId).in('conversation_id', threads))) > 0
      ? null
      : 'You have not replied in a sandbox conversation yet.'
  }),
  'L3.6': inSandbox(async (c) =>
    (await n(c.db.from('lead_entry_points').select('id', HEAD).eq('space_id', c.sandbox))) > 0 ? null : 'No lead has come through a sandbox door yet.',
  ),
  'L3.7': async (c) => ((await n(c.db.from('segments').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'You have not built a segment yet.'),
  'L3.9': inSandbox(async (c) =>
    (await n(c.db.from('contact_import').select('id', HEAD).eq('target_space_id', c.sandbox).eq('created_by', c.profileId).not('committed_at', 'is', null))) > 0
      ? null
      : 'No finished import into your sandbox yet.',
  ),
  'L3.10': async (c) =>
    (await n(c.db.from('network_contacts').select('id', HEAD).eq('owner_id', c.profileId).in('source', ['card_scan', 'poster']))) > 0
      ? null
      : 'You have not saved a contact from a card scan yet.',
  'L3.11': async (c) => {
    const booked = await n(c.db.from('space_bookings').select('id', HEAD).eq('member_profile_id', c.profileId))
    if (!booked) return 'You have not booked a slot yet.'
    return (await n(c.db.from('space_bookings').select('id', HEAD).eq('member_profile_id', c.profileId).not('cancelled_at', 'is', null))) > 0
      ? null
      : 'The booking is there. Now cancel it.'
  },
  // Confirming a date writes this activity line (find-time-actions.ts confirmPlanTime); it is the vote closing.
  'L3.12': inSandbox(async (c) =>
    (await n(c.db.from('space_plan_activity').select('id', HEAD).eq('actor_profile_id', c.profileId).eq('actor_space_id', c.sandbox).like('summary', 'Confirmed %'))) > 0
      ? null
      : 'No date vote confirmed in your sandbox yet.',
  ),
  'L3.13': suppressed,
  'L4.1': inSandbox(async (c) =>
    (await n(c.db.from('campaigns').select('id', HEAD).eq('space_id', c.sandbox).eq('created_by', c.profileId).not('block_json', 'is', null))) > 0
      ? null
      : 'No email built in Email Studio for your sandbox yet.',
  ),
  'L4.4': async (c) =>
    (await n(c.db.from('automation_rules').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'You have not built an automation yet.',
  'L4.7': async (c) => ((await audited(c, 'email.check.refused')) > 0 ? null : 'The email check has not stopped an email of yours yet.'),
  'L4.10': inSandbox(async (c) => {
    const { data } = await c.db.from('spaces').select('preferences').eq('id', c.sandbox).maybeSingle()
    return Object.keys(readSpaceEmailStyle((data as { preferences: unknown } | null)?.preferences)).length > 0 ? null : 'Your sandbox email style is not saved yet.'
  }),
  'L4.11': async (c) => ((await n(c.db.from('funnels').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'You have not built a funnel yet.'),
  'L4.12': inSandbox(async (c) =>
    (await n(c.db.from('contact_channel_preferences').select('id', HEAD).eq('space_id', c.sandbox).eq('state', 'unsubscribed'))) > 0
      ? null
      : 'No sandbox contact is unsubscribed yet.',
  ),
  'L5.1': async (c) => ((await n(c.db.from('qr_codes').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'You have not made a code yet.'),
  'L5.3': async (c) =>
    (await n(c.db.from('qr_codes').select('id', HEAD).eq('created_by', c.profileId).eq('destination_type', 'url').not('source_tag', 'is', null))) > 0
      ? null
      : 'You have not minted a tagged short link yet.',
  // Passes at In review on purpose: the seeder has no sandbox target, so a published listing would be a real one.
  'L5.11': async (c) =>
    (await n(c.db.from('listing_intake').select('id', HEAD).eq('created_by', c.profileId))) > 0 ? null : 'You have not put a listing through the seeder yet.',
  'L6.7': inSandbox(async (c) => {
    const { data } = await c.db.from('commerce_products').select('metadata').eq('owner_space_id', c.sandbox).eq('product_kind', 'digital').limit(50)
    const rows = (data as { metadata: unknown }[] | null) ?? []
    return rows.some((r) => {
      const d = readDelivery('digital', r.metadata)
      return d?.mode === 'download' && !!d.url
    })
      ? null
      : 'No sandbox product hands over a file yet.'
  }),
  'L6.9': inSandbox(async (c) =>
    (await n(c.db.from('space_service_types').select('id', HEAD).eq('space_id', c.sandbox).gt('deposit_cents', 0))) > 0
      ? null
      : 'No sandbox service has a deposit yet.',
  ),
  'L7.1': async (c) => {
    const { data } = await c.db.from('support_ticket_messages').select('ticket_id').eq('author_id', c.profileId).eq('is_internal', false).limit(50)
    const tickets = [...new Set(((data as { ticket_id: string }[] | null) ?? []).map((m) => m.ticket_id))]
    if (!tickets.length) return 'You have not answered a support ticket yet.'
    return (await n(c.db.from('support_tickets').select('id', HEAD).in('id', tickets).not('resolved_at', 'is', null))) > 0
      ? null
      : 'Your answer is there. Now resolve the ticket.'
  },
  'L7.11': suppressed,
  'L7.5': async (c) => ((await audited(c, 'member.magic_link.sent')) > 0 ? null : 'You have not sent a sign-in link yet.'),
  'L8.3': async (c) => ((await n(c.db.from('pages').select('id', HEAD).eq('updated_by', c.profileId))) > 0 ? null : 'You have not saved a page in the page editor yet.'),
  'L8.11': async (c) => ((await audited(c, 'build_access.revoke')) > 0 ? null : 'You have not revoked a library grant yet.'),
  'L8.12': finishedTodo,
  'L9.2': async (c) =>
    (await n(c.db.from('admin_audit_log').select('id', HEAD).eq('actor_id', c.profileId).in('action', ['role.assign', 'web_role.assign']))) >= 2
      ? null
      : 'Grant a role, then remove it. The audit log shows fewer than two role changes by you.',
  'L9.5': async (c) => ((await n(c.db.from('team_notes').select('id', HEAD).eq('author_profile_id', c.profileId))) > 0 ? null : 'You have not written a note on a teammate yet.'),
  'L9.3': async (c) =>
    (await n(c.db.from('member_tags').select('id', HEAD).eq('tag_key', 'team').eq('context->onboarding->>assignedBy', c.profileId))) > 0
      ? null
      : 'You have not assigned onboarding to anyone yet.',
}

/** Whether an Auto task's result can be seen. With no proof, the task is checked off with a tick. */
export function hasProof(key: string | undefined): boolean {
  return !!key && Object.hasOwn(PROOFS, key)
}

/** Run one task's proof for one teammate. `missing` is the plain sentence to show when it fails. */
export async function runProof(key: string, profileId: string, sandboxSpaceId: string | null): Promise<{ ok: boolean; missing?: string }> {
  const proof = Object.hasOwn(PROOFS, key) ? PROOFS[key] : null
  if (!proof) return { ok: false, missing: 'This task has no check yet.' }
  try {
    const missing = await proof({ db: createAdminClient(), profileId, sandbox: sandboxSpaceId })
    return missing ? { ok: false, missing } : { ok: true }
  } catch {
    return { ok: false, missing: 'The check could not run. Try again in a moment.' }
  }
}
