import type { AppId } from './app-overviews'

type Days = readonly [number, number]
type Marks = readonly [number, number, number, number]
export type Wave = '1'|'2'|'3'|'Hold'

function plan(rubric: Marks, wave: Wave, build: Days, test: Days, work: string, needs: string) {
  return {rubric, wave, build, test, work, needs,
    percent:rubric.reduce((sum,n)=>sum+5*n,0),
    lift:[build[0]+test[0],build[1]+test[1]] as Days,
  }
}

// 21 Dec 2026. Equal weights for user, management, connected workflow and recovery.
// Estimates refer to the complete app, including sub-tools and both Relay workspaces.
export const estimates: Record<AppId, ReturnType<typeof plan>> = {
  events: plan([5,5,4,4],'1',[1,3],[3,5],
    "Close any gaps between RSVP, cancellation, calendar updates and guest notices.", "Bookings, Calendar, Check-in & Loyalty"),
  circles: plan([5,5,4,4],'1',[1,3],[3,5],
    "Align private group access with membership expiry and recurring event invites.", "Team, Memberships, Events"),
  market: plan([4,3,3,2],'Hold',[9,17],[4,7],
    "Keep Classifieds gated. Finish review, location precision, report handling and replies for listings including Housing.", "Release decision, moderation, Relay"),
  messages: plan([4,4,4,3],'2',[11,20],[5,9],
    "Finish Inbox threading, restore draft history and preserve source links through Sales Flow. Keep AI suggestions optional and reviewable.", "Team, Calendar, consent"),
  qr: plan([5,4,4,3],'1',[2,5],[2,4],
    "Enforce batch limits atomically and keep printed links stable when a plan changes.", "Plan limits, link routing"),
  maps: plan([5,3,3,3],'3',[7,13],[3,6],
    "Add Space sharing and connect the Calendar receiver. Revision recovery and revocable view links are built. Keep private maps owner-only by default.", "Team, storage, Calendar"),
  cards: plan([5,3,3,3],'2',[3,6],[3,6],
    "Finish badge loss, transfer and replacement states. Show the physical card status independently of the virtual profile QR.", "NFC hardware, Device Studio"),
  spot: plan([5,5,4,3],'1',[1,3],[3,5],
    "Reconcile personal and Space publication states and correct attribution after a profile or link change.", "QR Studio, Websites"),
  staff: plan([4,5,4,3],'1',[2,5],[3,5],
    "Close gaps in invitations, role changes and offboarding for both staff and independent collaborators.", "Identity and role enforcement"),
  time: plan([4,4,4,3],'1',[4,8],[3,6],
    "Extend move warnings to direct edits and dates outside the loaded calendar. Resolve concurrent updates without duplicate tasks.", "Team, time zones, Relay"),
  learn: plan([5,5,4,4],'2',[1,3],[3,5],
    "Preserve lesson progress through course changes, expiry and renewal across personal and Space libraries.", "Academy, Memberships"),
  chart: plan([5,4,4,3],'3',[4,8],[4,7],
    "Verify personal chart export across all four systems. Complete client report permissions, session clearing and print handling.", "Consent, Team, printing"),
  shop: plan([5,5,4,3],'2',[3,7],[4,7],
    "Finish indexed archive search and reconcile stock, fulfillment and partial refunds for multi-seller orders.", "Payments, inventory, Orders"),
  book: plan([5,5,4,4],'1',[2,4],[3,6],
    "Close remaining booking conflicts for shared rooms and staff. Handle retries and deposits across time zones.", "Calendar, payments"),
  members: plan([5,5,4,4],'2',[2,5],[4,7],
    "Keep benefits synchronized after failed renewals, recovery and cancellation, including existing tickets and Circle access.", "Payments, Circles, Events"),
  web: plan([5,4,4,4],'2',[3,7],[4,7],
    "Resolve differences between draft and published pages on hosted sites and connected domains when a source changes.", "Publishing, domains, Bookings"),
  program: plan([3,4,3,2],'3',[7,14],[4,7],
    "Complete chapter authoring, enrollment and Quest credit across Frequency and independent Journeys. Prevent duplicate rewards.", "Journeys, Circles, rewards"),
  audio: plan([4,4,3,3],'3',[6,11],[4,8],
    "Supply the purchase decision and private media delivery; paid recordings stay closed until both. Check access to saved audio and RSS feeds whenever an entitlement changes.", "Listen, media, Memberships"),
  insight: plan([4,4,3,4],'2',[2,5],[3,5],
    "Make date ranges, attribution assumptions and partial data visible. Handle reporting beyond the source cap.", "Attribution, QR Studio, Bookings"),
  give: plan([4,4,4,3],'2',[2,5],[4,7],
    "Reconcile fund totals with successful gifts, reversals, refunds and delivery of receipts.", "Payments, reporting"),
  drive: plan([4,4,3,3],'3',[6,11],[4,7],
    "Remove dependencies on Frequency’s own Space. Enforce opt-outs and duplicate protection across scheduling and retry.", "Consent, Relay, test email"),
  hunt: plan([4,4,3,3],'3',[7,14],[5,9],
    "Complete reward redemption at venues and checkpoint retry on reconnect. Partner withdrawal is done. Limit the first pilot to a free two-stop trail.", "QR Studio, Partners, device tests"),
  door: plan([4,4,4,3],'1',[4,8],[4,8],
    "Unify door admission and Regulars rewards. Reconcile simultaneous scans, offline entry and loyalty reversals separately.", "Events, staff roles, two scanners"),
  partner: plan([4,4,4,3],'3',[2,6],[4,6],
    "Revoke shared listings cleanly and restrict shared benefits to eligible ownership arrangements.", "Team, cross-listing"),
  network: plan([4,5,4,3],'3',[2,6],[4,6],
    "Check chapter overrides, leader reassignment and separation between sibling chapters as parent settings change.", "Team, network permissions"),
  guide: plan([3,4,2,2],'3',[8,16],[4,8],
    "Route unresolved visitor questions into an assigned Relay queue. Link each reply to a current, approved source or a human.", "Relay, public FAQ, contact consent"),
  device: plan([2,4,3,2],'3',[9,18],[5,10],
    "Build the Space owner kit flow for a staff-operated writer, including pairing, supported records, verification and recovery.", "Unicorn programmer, tags, browser USB"),
}
export const waveNames: Record<Wave,string> = {
  '1':'First visit', '2':'Return visits and sales', '3':'Expanded workflows', Hold:'On hold',
}

export function summarize(ids: AppId[]) {
  const total={points:0,build:[0,0],test:[0,0],lift:[0,0]}
  for (const id of ids) {
    const item=estimates[id]
    total.points+=item.percent
    for (const key of ['build','test','lift'] as const) {
      total[key][0]+=item[key][0]
      total[key][1]+=item[key][1]
    }
  }
  return {...total, mean:ids.length ? Math.round(total.points/ids.length) : null}
}
