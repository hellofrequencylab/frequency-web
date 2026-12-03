'use server'

// The people one sent campaign reached, each with the ONE delivery state every Marketing screen shares
// (lib/email-studio/campaign-delivery.ts). Read-only; the marketing read floor, same as the stats panel beside it.

import { requireAdmin } from '@/lib/admin/guard'
import { parseInput, uuid } from '@/lib/validation'
import { readCampaignEvents, readCampaignIntended } from '@/lib/email-studio/analytics'
import { deliveryStateFromEvents, type DeliveryState } from '@/lib/email-studio/campaign-delivery'

export interface CampaignPerson {
  email: string
  state: DeliveryState
}

export async function campaignPeopleAction(campaignId: string): Promise<CampaignPerson[]> {
  await requireAdmin('admin', { staff: 'marketing', staffLevel: 'read' })
  const id = parseInput(uuid, campaignId)
  const [events, intended] = await Promise.all([readCampaignEvents([id]), readCampaignIntended([id])])
  const byEmail = events.get(id) ?? new Map<string, Set<string>>()
  const people = new Set<string>([...(intended.get(id) ?? []), ...byEmail.keys()])
  return [...people].sort().map((email) => ({ email, state: deliveryStateFromEvents(byEmail.get(email) ?? []) }))
}
