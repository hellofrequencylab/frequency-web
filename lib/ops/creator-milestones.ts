import 'server-only'
import { track } from '@/lib/analytics/track'
import type { HostRow } from './host-health-core'

type Snapshot = {
  available: boolean
  unreadable: readonly string[]
  rows: readonly Pick<HostRow, 'key' | 'kind' | 'own' | 'signals'>[]
}

/** First observation per host. The dashboard remains the source for current totals.
 * No actor means no automation. Guest identity never enters the ledger or a pixel. */
export async function recordHostMilestones(snapshot: Snapshot, withinBudget: () => boolean): Promise<void> {
  if (!snapshot.available || snapshot.unreadable.length) throw new Error('Incomplete host snapshot')
  const eligible = snapshot.rows.filter(r => !r.own && r.signals['host.first_outside_rsvp'])
  for (let i = 0; i < eligible.length; i += 5) {
    if (!withinBudget()) throw new Error('Host milestone time budget reached')
    await Promise.all(eligible.slice(i, i + 5).map(async row => {
      const first = row.signals['host.first_outside_rsvp']
      const emit = (name: 'host.first_outside_rsvp' | 'host.repeat_attendee') =>
        track(name, { hostKind: row.kind, firstRsvpAt: first }, null, {
          idempotencyKey: name + ':' + row.key, mirrorGa: false,
        })
      await emit('host.first_outside_rsvp')
      if (row.signals['host.repeat_attendee'] > 0) await emit('host.repeat_attendee')
    }))
  }
}

export async function recordCallResult(dealId: string, previousVersion: string, outcome: 'held' | 'no_show') {
  if (!dealId || !previousVersion || (outcome !== 'held' && outcome !== 'no_show')) return
  await track('walkthrough.outcome', { outcome }, null, {
    idempotencyKey: 'walkthrough.outcome:' + dealId + ':' + previousVersion, mirrorGa: false,
  })
}
