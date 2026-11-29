// The row a deal's booked meeting writes on the team calendar (SCAN-1384). Pure: no IO.

/** How long a meeting holds on the calendar when the deal form only asks for a start. */
const DEAL_MEETING_MINUTES = 30

const DEAL_MEETING_SOURCE = 'crm_deal'

interface DealMeetingEntry {
  kind: 'meeting'
  title: string
  notes: string | null
  all_day: false
  starts_at: string
  ends_at: string
  time_zone: string
  status: 'confirmed'
  blocks_time: true
  visibility: 'team'
  source_kind: typeof DEAL_MEETING_SOURCE
  source_id: string
  metadata: { deal_id: string }
}

/** Null when the start is not a real instant. Title and notes are cut to the table's limits. */
export function dealMeetingEntry(input: {
  dealId: string
  dealTitle: string
  startsAt: string
  body: string
  timeZone: string
}): DealMeetingEntry | null {
  const start = Date.parse(input.startsAt)
  if (Number.isNaN(start)) return null
  const deal = input.dealTitle.trim() || 'a deal'
  const notes = input.body.trim()
  return {
    kind: 'meeting',
    title: `Meeting: ${deal}`.slice(0, 200),
    notes: notes ? notes.slice(0, 4000) : null,
    all_day: false,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + DEAL_MEETING_MINUTES * 60_000).toISOString(),
    time_zone: input.timeZone,
    status: 'confirmed',
    blocks_time: true,
    visibility: 'team',
    source_kind: DEAL_MEETING_SOURCE,
    source_id: input.dealId,
    metadata: { deal_id: input.dealId },
  }
}
