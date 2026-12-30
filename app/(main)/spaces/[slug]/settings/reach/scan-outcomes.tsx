import 'server-only'
import { scanTrend } from '@/lib/spaces/scan-trend'
import { SectionHeader } from '@/components/ui/section-header'
import { getCallerProfile } from '@/lib/auth'
import { loyaltyEnabled, loyaltyOwnerGate } from '@/lib/loyalty/store'
import { getSpaceCapabilities } from '@/lib/spaces/entitlements'
import { spaceFunctionAccess } from '@/lib/spaces/functions'
import { BOOKING_TOUCH_EVENT } from '@/lib/qr/booking-touch'
import { completeReachRows } from '@/lib/spaces/reach-pages'
import { reachOutcomesInWindow, reachPeriod, reachTotalsOnly, scanCoverage } from '@/lib/spaces/reach-outcomes'
import { getSpaceById } from '@/lib/spaces/store'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'

async function readOutcomes(spaceId: string, from: string, until: string) {
  try {
    const caller = await getCallerProfile()
    if (!caller || !spaceId) return
    const space = await getSpaceById(spaceId)
    if (space?.status !== 'active' || space.id !== spaceId || space.ownerProfileId !== caller.id) return
    const caps = await getSpaceCapabilities(space, caller.id)
    if (!caps.canEditProfile || !spaceFunctionAccess(space, 'qr', caps.role)) return
    const canBook = spaceFunctionAccess(space, 'availability', caps.role)
    const canVisit = loyaltyEnabled() && spaceFunctionAccess(space, 'events', caps.role) && await loyaltyOwnerGate(spaceId)
    // Authenticated clients have no grants on qr_scans or loyalty_stamps. Reads here are
    // owner-only, feature-gated, and aggregate before anything reaches the browser.
    const db = createAdminClient()
    const scans = await completeReachRows(() => db.from('qr_scans')
      .select('id, qr_code_id, profile_id, scanned_at, medium, qr_codes!inner(space_id, slug, title)', { count: 'exact' })
      .eq('qr_codes.space_id', spaceId).gte('scanned_at', from).lt('scanned_at', until))
    if (!scans) {
      // Too many scans to match to people. The totals can still be counted exactly.
      const rows = await reachTotalsOnly(async (channel, anonymousOnly) => {
        const query = db.from('qr_scans').select('id, qr_codes!inner(space_id)', { count: 'exact', head: true })
          .eq('qr_codes.space_id', spaceId).eq('medium', channel).gte('scanned_at', from).lt('scanned_at', until)
        const { count, error } = await (anonymousOnly ? query.is('profile_id', null) : query)
        return error ? null : count
      })
      return { rows, totalsOnly: true }
    }
    if (!scans.length) return { rows: [], totalsOnly: false }
    const session = canBook ? await createClient().catch(() => null) : null
    const [bookings, stamps, receipts] = await Promise.all([
      session ? completeReachRows(() => session.from('space_bookings')
        .select('id, member_profile_id, created_at, status', { count: 'exact' })
        .eq('space_id', spaceId).eq('status', 'confirmed')
        .gte('created_at', from).lt('created_at', until)) : null,
      canVisit ? completeReachRows(() => db.from('loyalty_stamps')
        .select('id, profile_id, visit_day, created_at, kind', { count: 'exact' })
        .eq('space_id', spaceId).eq('kind', 'visit')
        .gte('created_at', from).lt('created_at', until)) : null,
      session && scans.some(row => !row.profile_id) ? completeReachRows(() => db.from('engagement_events')
        .select('id, source, context', { count: 'exact' })
        .eq('event_type', BOOKING_TOUCH_EVENT).eq('context->>spaceId', spaceId)
        .gte('created_at', from).lt('created_at', until)) : [],
    ])
    return { rows: reachOutcomesInWindow(scans, receipts ? bookings : null, stamps, from, until, receipts ?? []), totalsOnly: false }
  } catch {
    return { rows: null, totalsOnly: false }
  }
}

export async function ScanOutcomes({ spaceId, from, until, days = 30 }: { spaceId: string; from: string; until: string; days?: number }) {
  const report = await readOutcomes(spaceId, from, until)
  if (!report) return null
  const { rows, totalsOnly } = report
  const coverage = rows && scanCoverage(rows)
  const period = reachPeriod(from, until)
  const measures = [
    ['Scans or taps', 'scans'], ['Signed-in people', 'signedIn'], ['Anonymous interactions', 'anonymous'],
    ['Confirmed bookings', 'bookings'], ['Verified visit days', 'visits'], ['People who returned', 'returned'],
  ] as const
  // Export the same aggregate cells the owner sees. A blank means unavailable, never zero.
  const csv = rows?.length ? [
    ['Activity', ...rows.map(r => r.channel.toUpperCase())],
    ...measures.map(([label, key]) => [label, ...rows.map(r => r[key] ?? '')]),
  ].map(line => line.join(',')).join('\r\n') : null
  return (
    <section aria-labelledby="scan-outcomes" className="mt-8">
      <SectionHeader id="scan-outcomes" title={`After a scan or tap, last ${days} days`} />
      {period && <p className="mb-2 text-meta text-muted">{period.label}</p>}
      {!rows || !rows.length ? (
        <p className="text-body-sm text-muted">{rows ? 'No scans or taps recorded in this period.' : 'The full scan report is unavailable right now. A source may be incomplete or exceed 25,000 rows.'}</p>
      ) : (
        <>
          {totalsOnly && (
            <p role="status" className="mb-3 text-body-sm text-warning">
              Totals only. The scan list for this period could not be read in full or has more than 25,000 rows, so we
              cannot match it to people, bookings or visits. The totals below are exact counts.
            </p>
          )}
          {coverage && (
            <p className="mb-3 text-body-sm text-muted">
              {coverage.identified.toLocaleString('en-US')} of {coverage.total.toLocaleString('en-US')} scans and taps
              {' '}({coverage.percent}%) came from signed-in visitors. Each interaction counts, including repeat scans.
              Guest bookings can also match a scan when the visitor agrees to analytics and books in the same browser within 24 hours.
            </p>
          )}
          <table className="w-full text-right text-body-sm tabular-nums" aria-labelledby="scan-outcomes">
            <thead><tr><th scope="col" className="py-2 text-left">Activity</th>{rows.map((r) => <th scope="col" key={r.channel}>{r.channel === 'qr' ? 'QR' : 'NFC'}</th>)}</tr></thead>
            <tbody>
              {measures.map(([label, key]) => (
                <tr key={key} className="border-t border-border">
                  <th scope="row" className="py-2 text-left font-normal text-muted">{label}</th>
                  {rows.map((r) => <td key={r.channel}>{r[key] ?? '--'}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {rows.map(row => row.codes?.length ? (
            <details key={row.channel} className="mt-3">
              <summary className="cursor-pointer text-body-sm font-semibold">
                {row.channel === 'qr' ? 'QR scans by code' : 'NFC taps by code'}
              </summary>
              <table className="mt-2 w-full table-fixed text-right text-body-sm tabular-nums">
                <thead><tr><th scope="col" className="w-1/2 text-left">Code</th>
                  <th scope="col">{row.channel === 'qr' ? 'Scans' : 'Taps'}</th>
                  <th scope="col" className="break-words">Bookings</th></tr></thead>
                <tbody>{row.codes.map(code => (
                  <tr key={code.slug} className="border-t border-border">
                    <th scope="row" className="break-words py-2 text-left font-normal">
                      {code.title} <span className="text-muted">/{code.slug}</span>
                    </th>
                    <td>{code.scans}</td><td>{code.bookings ?? '—'}</td>
                  </tr>
                ))}</tbody>
              </table>
              <p className="text-meta text-muted">If two codes were used at the same time, neither gets credit for the booking.</p>
            </details>
          ) : null)}
          {csv && (
            <a
              download={`scan-outcomes-${period?.file ?? `${days}-days`}.csv`}
              href={`data:text/csv;charset=utf-8,${encodeURIComponent(csv)}`}
              className="mt-3 inline-block text-body-sm text-primary-strong underline"
            >Download scan report (CSV)</a>
          )}
          <p className="mt-3 text-meta text-muted">
            Bookings use the latest matching scan or tap in this period. Regulars visits use the latest scan by that member.
            If both channels were recorded at that moment, neither gets credit. Changing a QR destination does not change earlier scans.
            A return counts on their second distinct visit day. A person can use both channels.
            We count anonymous scans separately and never use guest names or emails to match activity. A scan can precede a booking without causing it.
            A dash or an empty CSV cell means a tool is off or a full count is unavailable. Reports support up to 25,000 rows per source.
          </p>
        </>
      )}
    </section>
  )
}

export async function ScanComparison({ spaceId, from, until, days = 30 }: { spaceId:string; from:string; until:string; days?:number }) {
  const caller = await getCallerProfile()
  if (!caller || !spaceId) return null
  const space = await getSpaceById(spaceId)
  if (space?.status !== 'active' || space.id !== spaceId || space.ownerProfileId !== caller.id) return null
  const caps = await getSpaceCapabilities(space,caller.id)
  if (!caps.canEditProfile || !spaceFunctionAccess(space,'qr',caps.role)) return null
  const trend = await scanTrend(from,until,async(start,end)=>{
    const { count, error } = await createAdminClient().from('qr_scans')
      .select('id,qr_codes!inner(space_id)',{count:'exact',head:true})
      .eq('qr_codes.space_id',spaceId).in('medium',['qr','nfc']).gte('scanned_at',start).lt('scanned_at',end)
    return error ? null : count
  })
  const period = reachPeriod(from, until)
  return <section aria-label="Scan comparison" className="mt-6 rounded-card border border-border p-4 text-body-sm">
    {trend ? <><p className="font-bold tabular-nums">{trend.now.toLocaleString('en-US')} scans and taps in the last {days} days</p>
      {period && <p className="text-meta text-muted">{period.label}</p>}
      <p>{trend.before.toLocaleString('en-US')} in the previous {days} days · {trend.delta===0 ? 'No change' : Math.abs(trend.delta).toLocaleString('en-US')+(trend.delta>0?' more':' fewer')}</p>
      <p className="mt-2 text-muted">{trend.tip}</p></> : <p>Scan comparison unavailable. Try again later.</p>}
  </section>
}
