import { FEBRUARY_METER_LIMITS as meters } from '@/lib/pricing/meter-limits'
import { quote, type Plan } from './plan-preview'

// Use the same tier table as the write gates. The calculator is not a subscription.
export function standardLimits(plan: Plan) {
  const q=quote(plan)
  if (plan.mode==='solo') return null
  const tier=q.collective?'collective':'business'
  return {
    name:q.title,
    codes:meters.space_qr[tier],
    journeys:meters.space_journey_publish[tier],
    circles:meters.space_circles[tier],
  }
}
