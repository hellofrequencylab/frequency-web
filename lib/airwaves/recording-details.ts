// THE EDIT FORM'S RULES (pure): what a person may type for a recording's title, description, transcript
// and chapters, and what is wrong when they may not. The form and the server action both ask here, so a
// message shown beside a field is the same one the server would give.
//
// Chapters are typed one per line, the way a podcast's show notes list them: `12:30 The second song`.
import { formatTime } from '@/components/airwaves/player/playback'
import type { Chapter } from './types'

export interface RecordingDetailsForm { title: string; description: string; transcript: string; chapters: string }
export type RecordingDetailsErrors = Partial<Record<keyof RecordingDetailsForm, string>>
export interface RecordingDetails { title: string; description: string | null; transcript: string | null; chapters: Chapter[] | null }

const TITLE_MAX = 200
const DESCRIPTION_MAX = 5_000
const TRANSCRIPT_MAX = 500_000
const CHAPTERS_MAX = 200
const CHAPTER_LINE = /^(?:(\d{1,3}):)?(\d{1,3}):(\d{2})\s+(.*\S)\s*$/

export function detailsForm(recording: { title: string; description: string | null; transcript: string | null; chapters: Chapter[] | null }): RecordingDetailsForm {
  return {
    title: recording.title,
    description: recording.description ?? '',
    transcript: recording.transcript ?? '',
    chapters: (recording.chapters ?? []).map(c => `${formatTime(c.startMs / 1000)} ${c.title}`).join('\n'),
  }
}

/** `existing` keeps what the text cannot show: a chapter's picture, and a start finer than a second. */
function parseChapters(text: string, existing: readonly Chapter[], durationSeconds: number | null): { chapters: Chapter[] } | { error: string } {
  const lines = text.split('\n').map((line, i) => ({ line: line.trim(), n: i + 1 })).filter(l => l.line)
  if (lines.length > CHAPTERS_MAX) return { error: `Use up to ${CHAPTERS_MAX} chapters.` }
  const chapters: Chapter[] = []
  for (const { line, n } of lines) {
    const match = CHAPTER_LINE.exec(line)
    const [hours, minutes, seconds] = match ? [Number(match[1] ?? 0), Number(match[2]), Number(match[3])] : [0, 0, 60]
    if (!match || seconds > 59 || (match[1] !== undefined && minutes > 59)) return { error: `Line ${n} needs a time and a name, like 12:30 The second song.` }
    const at = hours * 3600 + minutes * 60 + seconds
    if (durationSeconds && at >= durationSeconds) return { error: `Line ${n} starts after the recording ends at ${formatTime(durationSeconds)}.` }
    if (match[4].length > TITLE_MAX) return { error: `Line ${n} is too long. Keep a chapter name to ${TITLE_MAX} characters.` }
    const before = existing.find(c => Math.floor(c.startMs / 1000) === at)
    const startMs = before?.startMs ?? at * 1000
    if (chapters.length && startMs <= chapters[chapters.length - 1].startMs) return { error: `Line ${n} has to start later than the line before it.` }
    chapters.push({ startMs, title: match[4], ...(before?.img ? { img: before.img } : {}) })
  }
  return { chapters }
}

export function readRecordingDetails(form: RecordingDetailsForm, recording: { chapters: Chapter[] | null; durationSeconds: number | null }): { value: RecordingDetails } | { errors: RecordingDetailsErrors } {
  const errors: RecordingDetailsErrors = {}
  const title = form.title.trim(), description = form.description.trim(), transcript = form.transcript.trim()
  if (!title) errors.title = 'Give the recording a title.'
  else if (title.length > TITLE_MAX) errors.title = `Keep the title to ${TITLE_MAX} characters.`
  if (description.length > DESCRIPTION_MAX) errors.description = `Keep the description to ${DESCRIPTION_MAX.toLocaleString('en-US')} characters.`
  if (transcript.length > TRANSCRIPT_MAX) errors.transcript = `Keep the transcript to ${TRANSCRIPT_MAX.toLocaleString('en-US')} characters.`
  const parsed = parseChapters(form.chapters, recording.chapters ?? [], recording.durationSeconds)
  if ('error' in parsed) errors.chapters = parsed.error
  if (Object.keys(errors).length || 'error' in parsed) return { errors }
  return { value: { title, description: description || null, transcript: transcript || null, chapters: parsed.chapters.length ? parsed.chapters : null } }
}
