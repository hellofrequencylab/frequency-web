import 'server-only'
import { after } from 'next/server'
import type { Outcome } from './outcomes'
import type { VeraTopic } from './recovery'

// Keep instrumentation separate from the feature's response path.
export async function recordQuality(...args: Parameters<typeof import('../usage').recordQuality>) {
  const ledger = await import('../usage')
  return ledger.recordQuality(...args)
}

export function reportOutcome(profileId: string | null, result: Outcome, topic: VeraTopic) {
  if (!profileId) return
  try {
    after(async () => { await recordQuality(profileId, result, topic) })
  } catch {
    // No request context (offline evaluation). Never let analytics block a task.
  }
}
