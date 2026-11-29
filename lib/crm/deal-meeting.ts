import 'server-only'
import { createClient } from '@/lib/supabase/server'
import { getSpaceById } from '@/lib/spaces/store'
import { HOME_TZ } from '@/lib/time/home-zone'
import { dealMeetingEntry } from './deal-meeting-core'

// A DEAL'S BOOKED MEETING ON THE TEAM CALENDAR (SCAN-1384). Logging a meeting with a time on a deal
// used to write a crm_activities note only, so the call never showed on the shared calendar or held
// its hour. This writes ONE team-only meeting entry on the deal's own Space, linked back to the deal
// through source_kind 'crm_deal' + source_id. The caller (the CRM action) has already passed the CRM
// gate; the Space and the title come from the deal row, never from the browser. Both the read and the
// write run as the signed-in person under the tables' own policies (staff and the Space's team pass).
//
// FAIL-SAFE BY RETURN VALUE: false when nothing was written, so the action can say so. It never throws.

type EntriesInsert = { from: (t: 'space_calendar_entries') => { insert: (row: Record<string, unknown>) => PromiseLike<{ error: unknown }> } }

export async function createCalendarEntryForDealMeeting(input: {
  dealId: string
  startsAt: string
  body: string
  createdBy: string
}): Promise<boolean> {
  try {
    const db = await createClient()
    const { data } = await db.from('crm_deals').select('space_id, title').eq('id', input.dealId).maybeSingle()
    const deal = data as { space_id?: string | null; title?: string | null } | null
    if (!deal?.space_id) return false
    const space = await getSpaceById(deal.space_id)
    const row = dealMeetingEntry({
      dealId: input.dealId,
      dealTitle: deal.title ?? '',
      startsAt: input.startsAt,
      body: input.body,
      timeZone: space?.timeZone ?? HOME_TZ,
    })
    if (!row) return false
    const { error } = await (db as unknown as EntriesInsert)
      .from('space_calendar_entries')
      .insert({ ...row, space_id: deal.space_id, created_by: input.createdBy })
    return !error
  } catch {
    return false
  }
}
