import 'server-only'

// THE AUTOPILOT PAGE READS AND WRITES (EMAIL-139, design screen S2). What the owner sees at the top of Automation:
// one row per moment over the Space's Autopilot sequences (lib/spaces/autopilot-rows.ts), and, for a Space that
// has none or is missing some, how many it could add. Turning a row on or off flips its sequences together; adding
// runs the same provisioner new Spaces use, narrowed to what this Space does, every one in Ask me first.
//
// authz-delegated: every function takes a Space id that the calling action already gated (requireAutomationEditor
// in lib/spaces/automation.ts) or the page already gated (canManage or staff), and binds every read and write to
// that space_id. FAIL-SAFE: a read error is an empty page, never a throw.

import { createAdminClient } from '@/lib/supabase/admin'
import { autopilotBouncing, autopilotYesTally } from '@/lib/spaces/autopilot-own'
import { log, briefError } from '@/lib/log'
import { startersFor, type StarterFacts } from '@/lib/spaces/autopilot-starters'
import { dripMergeValues, fillDripMergeFields } from '@/lib/spaces/drip-merge'
import { autopilotRows, type AutopilotRow, type AutopilotSequence } from '@/lib/spaces/autopilot-rows'

type Row = Record<string, unknown>
type Res<T> = PromiseLike<{ data: T | null; error: unknown; count?: number | null }>
interface Q<T> extends Res<T> {
  eq: (c: string, v: string | boolean) => Q<T>
  in: (c: string, v: readonly string[]) => Q<T>
  not: (c: string, op: string, v: null) => Q<T>
  or: (f: string) => Q<T>
  order: (c: string, o: { ascending: boolean }) => Q<T>
  limit: (n: number) => Q<T>
}
const db = () =>
  createAdminClient() as unknown as {
    from: (t: string) => {
      select: (c: string, o?: { count: 'exact'; head: true }) => Q<Row[]>
      update: (p: Row) => Q<Row[]>
    }
  }

export interface AutopilotPage {
  rows: AutopilotRow[]
  /** Starters that fit this Space and that it does not have yet. */
  missing: number
  /** EMAIL-140: every Autopilot email sends without asking (approval_mode auto on all of them). */
  sendsOnItsOwn?: boolean
  /** EMAIL-140: how the owner answered recent Autopilot emails, for "You have said yes to N of the last M". */
  tally?: { yes: number; answered: number }
  /** EMAIL-140: back in Ask me first because too many recent Autopilot emails bounced (screen S2d). */
  pausedItself?: boolean
  /** EMAIL-237 (canvas S2f): the Space page has no event and no service yet, so there is too little to write from. */
  thin?: boolean
}

/** What this Space does, for picking which starters fit: any event it hosts, any booking or bookable service. */
export async function readStarterFacts(spaceId: string): Promise<StarterFacts> {
  const has = async (table: string, filter: (q: Q<Row[]>) => Q<Row[]>) => {
    try {
      const { count, error } = await filter(db().from(table).select('id', { count: 'exact', head: true }))
      return !error && (count ?? 0) > 0
    } catch {
      return false
    }
  }
  const [hosted, booked, services] = await Promise.all([
    has('events', (q) => q.or(`host_space_id.eq.${spaceId},space_id.eq.${spaceId}`)),
    has('space_bookings', (q) => q.eq('space_id', spaceId)),
    has('space_service_types', (q) => q.eq('space_id', spaceId)),
  ])
  return { hostsEvents: hosted, takesBookings: booked || services }
}

/** The Autopilot rows for a Space and how many more starters it could add. */
export async function loadAutopilot(spaceId: string): Promise<AutopilotPage> {
  if (!spaceId) return { rows: [], missing: 0 }
  try {
    const { data: seqs, error } = await db()
      .from('space_drip_sequences')
      .select('id, autopilot_kind, enabled, approval_mode')
      .eq('space_id', spaceId)
      .not('autopilot_kind', 'is', null)
    if (error) return { rows: [], missing: 0 }
    const ids = (seqs ?? []).map((s) => String(s.id))
    const { data: steps } = ids.length
      ? await db()
          .from('space_drip_steps')
          .select('sequence_id, step_order, subject, body')
          .eq('space_id', spaceId)
          .in('sequence_id', ids)
          .order('step_order', { ascending: true })
      : { data: [] as Row[] }
    const first = new Map<string, Row>()
    for (const st of steps ?? []) if (!first.has(String(st.sequence_id))) first.set(String(st.sequence_id), st)
    // The preview reads as a guest would get it with nothing known about them: the greeting falls back, and a line
    // whose field is empty (the service name) is left out. No sample names (owner rule).
    const blank = dripMergeValues({ callLink: '', contactName: null, context: {} })
    const sequences: AutopilotSequence[] = (seqs ?? []).map((s) => ({
      id: String(s.id),
      kind: String(s.autopilot_kind),
      enabled: s.enabled !== false,
      subject: fillDripMergeFields(String(first.get(String(s.id))?.subject ?? ''), blank, { inline: true }),
      body: fillDripMergeFields(String(first.get(String(s.id))?.body ?? ''), blank),
    }))
    const have = new Set(sequences.map((s) => s.kind))
    const facts = await readStarterFacts(spaceId)
    const fits = startersFor(facts)
    const sendsOnItsOwn = (seqs ?? []).length > 0 && (seqs ?? []).every((s) => s.approval_mode === 'auto')
    const any = (seqs ?? []).length > 0
    const [tally, bouncing] = await Promise.all([
      any ? autopilotYesTally(spaceId) : Promise.resolve({ yes: 0, answered: 0 }),
      any && !sendsOnItsOwn ? autopilotBouncing(spaceId) : Promise.resolve(false),
    ])
    return {
      rows: autopilotRows(sequences),
      missing: fits.filter((s) => !have.has(s.kind)).length,
      sendsOnItsOwn,
      tally,
      pausedItself: bouncing,
      thin: !facts.hostsEvents && !facts.takesBookings,
    }
  } catch (err) {
    log.error('spaces.autopilot.page_read_failed', { spaceId, error: briefError(err) })
    return { rows: [], missing: 0 }
  }
}

/** Turn every Autopilot sequence in a row on or off. Only this Space's Autopilot sequences can move. */
export async function setAutopilotSequences(spaceId: string, sequenceIds: readonly string[], on: boolean): Promise<boolean> {
  const ids = sequenceIds.map(String).filter(Boolean).slice(0, 10)
  if (!spaceId || ids.length === 0) return false
  try {
    const { error } = await db()
      .from('space_drip_sequences')
      .update({ enabled: on })
      .eq('space_id', spaceId)
      .in('id', ids)
      .not('autopilot_kind', 'is', null)
    return !error
  } catch {
    return false
  }
}
