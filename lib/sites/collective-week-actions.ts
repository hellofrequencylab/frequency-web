'use server'

import { practiceRequest } from './collective-week-server'

// authz-delegated: practiceRequest rechecks the published roster, caller and management capabilities.
export async function practiceAction(input: unknown) {
  try {
    return await practiceRequest(input)
  } catch {
    return { error:'The calendar could not be checked. Please try again.' }
  }
}
