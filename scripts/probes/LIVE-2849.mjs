// LIVE-2849: the free walkthrough books through the Frequency Space with a team of reps, like a studio (owner
// 2026-12-02: "I want them through Frequency but feature both Daniel Tyack and Feargal Walsh as a rep they can
// book with ... You can select any or one"). Fails on the tree before: the call lived on the Daniel Tyack Space,
// and a booker could not pick a person (a by-turns service always went to whoever was free).
// Checks: the call link is the Frequency Space; a booker's pick narrows the hosts in both the slot read and the
// booking write; each host's own Space calendar keeps them busy; the booking page offers "Any available" and each
// rep by name; the guest and member doors carry the pick.
import { readFileSync } from 'node:fs'

const r = (f) => readFileSync(f, 'utf8')
const bad = []
const call = r('lib/events/creator-call.ts')
if (!/CREATOR_CALL_SPACE_SLUG = 'frequency'/.test(call)) bad.push('the walkthrough still books through a personal Space')
const hosts = r('lib/spaces/booking-hosts.ts')
if (!/export function onlyHost\(/.test(hosts)) bad.push('no way to narrow a team service to one picked host')
const b = r('lib/spaces/booking.ts')
const filtersSlots = /onlyHost\(await readServiceHosts\(spaceId, service\?\.id\), hostId\)/.test(b)
const filtersPlacement = /const roster = await readServiceHosts\(spaceId, service\?\.id\)[\s\S]{0,650}const hosts = onlyHost\(roster, params\.hostId\)/.test(b)
if (!filtersSlots || !filtersPlacement) bad.push('the pick is not applied to both the open times and the booking')
if ((b.match(/readHostOwnBlocks\(spaceId, hosts, now\.toISOString\(\)\)/g) ?? []).length < 2) bad.push("a host's own calendar does not keep them busy")
if (!/reps\?: ServiceRep\[\]/.test(b) || !/withReps\(spaceId/.test(b)) bad.push('services do not name the reps a booker can pick')
const ui = r('components/spaces/booking-service-member.tsx')
if (!/'Any available'/.test(ui) || !/data-booking-reps/.test(ui)) bad.push('the booking page has no Any available / rep choice')
const picker = r('components/spaces/booking-picker.tsx')
if (!/browserTimeZone\(\), hostId, roomId\)/.test(picker) || !/timeZone: browserTimeZone\(\),\s*\n\s*hostId, roomId,/.test(picker)) bad.push('the booking does not carry the picked rep')
if (!/listPublicOpenSlots\(space\.id, serviceTypeId, typeof hostId === 'string' \? hostId : null\)/.test(r('lib/spaces/booking-actions.ts'))) bad.push('the guest door ignores the picked rep')
if (bad.length) {
  console.error(bad.map((x) => `✗ ${x}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2849: the walkthrough books through Frequency with Any available or a named rep')
