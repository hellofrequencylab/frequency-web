import type { CrmDeal } from './pipeline-core'
import { dayInZone } from '@/lib/time/zone'

type Deal = Pick<CrmDeal, 'id' | 'title' | 'owner' | 'status' | 'closed_at' | 'expected_close_date' | 'updated_at'>
const DAY = 86_400_000
// An old deal record warrants review. It does not imply that nobody has been in touch.
export function dealsForReview(deals: Deal[], now = new Date()) {
  const today = dayInZone(now)
  return deals.flatMap(deal => {
    if (deal.status !== 'open' || deal.closed_at) return []
    const last = Date.parse(deal.updated_at)
    const days = Math.floor((now.getTime() - last) / DAY)
    const due = deal.expected_close_date
    const overdue = !!(due && /^\d{4}-\d\d-\d\d$/.test(due) && due < today)
    if (!overdue && !(days >= 14)) return []
    return [{
      deal,
      rank: overdue ? 0 : 1,
      date: (overdue ? due : deal.updated_at) ?? '',
      reason: overdue ? `Expected close ${due}` : `Deal unchanged for ${days} days`,
    }]
  }).sort((a,b) => a.rank - b.rank || a.date.localeCompare(b.date) || a.deal.id.localeCompare(b.deal.id))
}
