// THE STARTER KIT (LIVE-3284, owner 2026-12-09: "a much more cohesive thing for anybody new to come in
// and feel comfortable starting their circle ... make sure every part of the process is clear").
//
// Every Starter Circle carries the same three pieces of help, stored as the template's `launch`
// callouts so staff edit them at /admin like any other template field and they travel into the
// builder as edit-mode notes. This module finds them by title and splits the first-meetup plan into
// its beats. Pure: no React, Next or Supabase.

import type { CircleCallout } from './templates'

export const KIT_NEED = 'What you need'
export const KIT_FIRST = 'Your first meetup'
export const KIT_INVITE = 'The invite'

export interface StarterKit {
  need: string | null
  /** The first meetup as beats ("Open (5 min)" + what to do), or one unlabelled beat. */
  firstMeetup: { label: string; body: string }[]
  invite: string | null
}

/** The four steps, in the same words on the Starter page, the gallery and the help article. */
export const START_STEPS: readonly { title: string; body: string }[] = [
  { title: 'Pick an idea', body: 'This one, another Starter, or your own from scratch.' },
  { title: 'Make it yours', body: 'Give it your name, day, time and place. It stays a private draft until you say go.' },
  { title: 'Invite three people', body: 'Copy the invite below and send it. Three is enough to begin.' },
  { title: 'Hold your first meetup', body: 'Follow the plan on this page, then pick the next date before everyone leaves.' },
]

const BEAT = /(Open|Main|Close)\s*\(([^)]*)\):\s*/g

/** "Open (5 min): a. Main (60 min): b." -> [{label:'Open · 5 min', body:'a.'}, ...]. Text with no
 *  beat markers comes back as one unlabelled beat, so a hand-edited plan still shows. */
export function splitFirstMeetup(text: string): { label: string; body: string }[] {
  const marks = [...text.matchAll(BEAT)]
  if (marks.length === 0) return text.trim() ? [{ label: '', body: text.trim() }] : []
  return marks.map((m, i) => {
    const from = (m.index ?? 0) + m[0].length
    const to = i + 1 < marks.length ? marks[i + 1].index : text.length
    const body = text.slice(from, to).trim()
    return { label: `${m[1]} · ${m[2].trim()}`, body: body.charAt(0).toUpperCase() + body.slice(1) }
  })
}

/** Tolerates a draft with no notes at all (an older profile row): that is simply no kit. */
export function starterKit(callouts: CircleCallout[] | null | undefined): StarterKit {
  const body = (title: string) => (callouts ?? []).find((c) => c.anchor === 'launch' && c.title === title)?.body.trim() || null
  const first = body(KIT_FIRST)
  return { need: body(KIT_NEED), firstMeetup: first ? splitFirstMeetup(first) : [], invite: body(KIT_INVITE) }
}
