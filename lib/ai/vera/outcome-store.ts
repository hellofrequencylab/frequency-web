import 'server-only'
import { after } from 'next/server'
import { hasConsent } from '@/lib/consent/consent'
import { createAdminClient } from '@/lib/supabase/admin'
import { log } from '@/lib/log'
import { summarizeOutcomes, type Feedback, type Outcome } from './outcomes'
import type { VeraTopic } from './recovery'

const KIND = 'vera_quality_v1'

// Only a bounded vocabulary is stored. Use the existing short-retention interaction
// stream without assigning activity, rewards or traits to a profile.
export async function recordQuality(profileId: string, result: Outcome | Feedback, topic: VeraTopic) {
  try {
    if (!(await hasConsent(profileId, 'analytics'))) return false
    const { error } = await createAdminClient().from('interaction_events').insert({
      kind: KIND, surface: 'vera', props: { result, topic, version: 1 },
    })
    if (error) throw error
    return true
  } catch {
    log.warn('vera.quality.unavailable', { kind: KIND })
    return false
  }
}

export function reportOutcome(profileId: string | null, result: Outcome, topic: VeraTopic) {
  if (!profileId) return
  try {
    after(async () => { await recordQuality(profileId, result, topic) })
  } catch {
    // No request context (offline evaluation). Never let analytics block a task.
  }
}

// Called only after requireAdmin. Keep reads bounded and clearly disclose sampling.
export async function qualitySnapshot() {
  try {
    const { data, error } = await createAdminClient().from('interaction_events')
      .select('props').eq('kind', KIND).eq('surface', 'vera').is('profile_id', null).is('session_id', null)
      .gte('occurred_at', new Date(Date.now() - 30 * 86400000).toISOString())
      .order('occurred_at', { ascending: false }).limit(501)
    if (error || !data) return null
    return { ...summarizeOutcomes(data.slice(0, 500)), sampled: data.length > 500 }
  } catch { return null }
}
