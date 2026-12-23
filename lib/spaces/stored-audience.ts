import { definitionToFilter, type AudienceFilter } from './audiences'

// Campaigns and sequences can target a saved segment. A segment definition
// itself cannot nest another one, so definitionToFilter intentionally drops
// the key. Dropping it here would send to the entire Space.
export function storedAudience(raw: unknown): AudienceFilter {
  if (raw && typeof raw === 'object' && ('segmentId' in raw || 'segment_id' in raw)) {
    const id = 'segmentId' in raw ? raw.segmentId : raw.segment_id
    // Invalid references must fail the scoped lookup, never turn into everyone.
    if (id != null) return { segmentId: typeof id === 'string' && id.trim() ? id.trim() : 'invalid-segment' }
  }
  return definitionToFilter(raw)
}
