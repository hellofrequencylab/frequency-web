import { normalizeHost, RESERVED_SITE_SUBDOMAINS, SITE_BASE_DOMAIN } from '@/lib/sites/host'
import { taskOrder } from './task-index'

// Candidates only. Never use this list to claim a host or authorize a request.
const candidateLabels = {
  maps: 'mindmap', qr: 'qr', spot: 'spotlight', events: 'events',
  chart: 'onesky', book: 'bookings', time: 'calendar', circles: 'circles',
  cards: 'card', door: 'checkin', members: 'memberships', shop: 'shop',
  give: 'giving', web: 'websites', learn: 'learn', staff: 'team', messages: 'relay',
  drive: 'campaigns', insight: 'insights', program: 'programs', audio: 'airwaves',
  partner: 'partners', network: 'locations', hunt: 'hunts', guide: 'concierge',
  device: 'devices', market: 'market',
} satisfies Record<(typeof taskOrder)[number], string>

type Inventory = {
  current?: readonly string[]
  former?: readonly string[]
  domains?: readonly string[]
}
const clean = (value: string) => normalizeHost(value).replace(/\.$/, '')

/** Offline only. Missing snapshots are unknown, never proof of availability.
 * A clear comparison still needs a release decision and a last-minute ownership check. */
export function inspectToolHosts(inventory: Inventory) {
  const set = (values?: readonly string[]) => new Set(values?.map(clean))
  const current = set(inventory.current)
  const former = set(inventory.former)
  const domains = set(inventory.domains)
  const complete = [inventory.current, inventory.former, inventory.domains].every(Array.isArray)
  return taskOrder.map(id => {
    const label = candidateLabels[id]
    const host = label + '.' + SITE_BASE_DOMAIN
    const conflicts: string[] = []
    if (RESERVED_SITE_SUBDOMAINS.has(label)) conflicts.push('reserved')
    if (current.has(label)) conflicts.push('current')
    if (former.has(label)) conflicts.push('former')
    if (domains.has(host) || domains.has('www.' + host)) conflicts.push('domain')
    if (!complete) conflicts.push('incomplete')
    return { id, host, conflicts }
  })
}
