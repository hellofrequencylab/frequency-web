// TEAM ONBOARDING IN PROJECTS, the pure half (owner 2026-12-16: "Journeys lead, one to-do per track").
//
// The Journeys are the one record of onboarding. A person's onboarding Project carries one to-do per track,
// marked with the label TRACK_TODO_LABEL plus the track's slug. That to-do only mirrors the Journey: its title
// shows "3 of 10" and it ticks itself when the track is done. It never keeps a second record of done.
//
// 🔴 A TICK IS NEVER TAKEN BACK. This model only ever moves a to-do from open to done. A to-do someone ticked
// by hand stays ticked even when the track is not finished, and undoing a lesson never reopens a to-do.

import { TRACKS, type TrackSlug } from './contract'
import type { TrackProgress } from './progress-core'

/** The label every track to-do carries, beside the track's slug. */
export const TRACK_TODO_LABEL = 'Onboarding'

const SLUGS: readonly string[] = TRACKS.map((t) => t.slug)

/** The track a to-do mirrors, read from its labels, or null when it is not a track to-do. */
export function trackOfTodo(labels: readonly string[]): TrackSlug | null {
  if (!labels.some((l) => l.toLowerCase() === TRACK_TODO_LABEL.toLowerCase())) return null
  return (labels.find((l) => SLUGS.includes(l)) as TrackSlug | undefined) ?? null
}

/** The to-do's title for a track at this progress: "Team onboarding: Track A, Welcome and how we work (3 of 10)". */
export function trackTodoTitle(slug: TrackSlug, progress: Pick<TrackProgress, 'done' | 'total'> | null): string {
  const def = TRACKS.find((t) => t.slug === slug)
  const name = def ? `Track ${def.code}, ${def.title}` : slug
  return progress && progress.total > 0 ? `Team onboarding: ${name} (${progress.done} of ${progress.total})` : `Team onboarding: ${name}`
}

interface TodoNow {
  title: string
  status: string
  labels: readonly string[]
}

/** What to write on one to-do so it mirrors its track, or null when nothing changes. Never reopens a tick. */
export function trackTodoPatch(todo: TodoNow, tracks: readonly TrackProgress[]): { title?: string; status?: 'done' } | null {
  const slug = trackOfTodo(todo.labels)
  if (!slug) return null
  const track = tracks.find((t) => t.slug === slug)
  if (!track) return null
  const patch: { title?: string; status?: 'done' } = {}
  const title = trackTodoTitle(slug, track)
  if (title !== todo.title) patch.title = title
  if (track.state === 'done' && todo.status !== 'done') patch.status = 'done'
  return Object.keys(patch).length ? patch : null
}
