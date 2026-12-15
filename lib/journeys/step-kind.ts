// The member-facing word for a step's kind, shared by the rebuilt Journey views (Library, Course).
// One set of names (2026-12-15 "Frequency Journeys" content rules): Reading, Video, Exercise,
// Reflection, Knowledge check, Resource, Practice. A plain 'lesson' has no kind word of its own.

import type { LeafType } from './tree'

const KIND: Partial<Record<LeafType, string>> = {
  video: 'Video',
  reading: 'Reading',
  exercise: 'Exercise',
  reflection: 'Reflection',
  check: 'Knowledge check',
  resource: 'Resource',
  practice: 'Practice',
}

/** "Exercise · 10 min", "Reading", "10 min", or null when the step carries neither. `own` is the
 *  author's own word for the step when its title leads with one ("Overview · ..."). */
export function stepKindLine(type: LeafType | null | undefined, minutes: number | null | undefined, own?: string | null): string | null {
  const parts = [own ?? (type ? KIND[type] ?? null : null), minutes && minutes > 0 ? `${minutes} min` : null].filter(Boolean)
  return parts.length ? parts.join(' · ') : null
}
