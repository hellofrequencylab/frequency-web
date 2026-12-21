'use server'

import { headers } from 'next/headers'
import { rateLimitOk } from '@/lib/rate-limit'
import { practiceRequest } from './collective-week-server'

// authz-delegated: practiceRequest rechecks the published roster, caller and management capabilities.
export async function practiceAction(input: unknown) {
  try {
    // The public day view fans out to every practitioner's diary; throttle it per visitor.
    if (typeof input === 'object' && input !== null && (input as { op?: unknown }).op === 'day') {
      const hdrs = await headers()
      const ip = hdrs.get('x-forwarded-for')?.split(',')[0]?.trim() || hdrs.get('x-real-ip') || 'unknown'
      if (!(await rateLimitOk('collective-day', ip, 60, '10 m', { whenUnconfigured: 'allow' }))) {
        return { error:'Too many calendar checks. Please wait a minute and try again.' }
      }
    }
    return await practiceRequest(input)
  } catch {
    return { error:'The calendar could not be checked. Please try again.' }
  }
}
