// A Program saying no, as something a screen can show (Path B, Programs, round 5).
//
// A server action that THROWS its reason is fine in development and wrong in production: Next.js
// replaces the message of an error thrown by a server action with a generic one before it reaches
// the browser, so the member would read "An error occurred" instead of the Program's own line.
// A refusal is therefore a value. The data layer throws `ProgramRefusal` (so every existing caller
// keeps its behaviour), and the action layer turns exactly that error, and no other, into data
// with `refusalLine`. Anything else stays an error: a database failure never reaches a member as text.
//
// Pure and dependency-free, so a mocked data layer in a test does not have to supply it.

/** What a member reads when a Program is paused or closed and has no line of its own. */
export const NOT_TAKING_CHAPTERS = 'This Program is not taking new Chapters right now.'

export class ProgramRefusal extends Error {
  readonly programRefusal = true
  constructor(message: string) {
    super(message)
    this.name = 'ProgramRefusal'
  }
}

/** The line to show when `error` is a Program's refusal, otherwise null. Checked by shape and
 *  not by `instanceof`, so it holds across module copies and bundles. */
export function refusalLine(error: unknown): string | null {
  if (typeof error !== 'object' || error === null) return null
  const e = error as { programRefusal?: unknown; message?: unknown }
  return e.programRefusal === true && typeof e.message === 'string' && e.message.length > 0 ? e.message : null
}

/**
 * PURE. The line a program Channel shows in place of "Start a Chapter", or null when the button
 * should be offered. `read` is what readProgramEnrollment answered: a closed Program gives its own
 * line, or the standard one. Null, an open Program, and a read that could not be made all give
 * null, because "no decision on file" is open (lib/programs/chapter-listings.ts).
 */
export function closedToNewChaptersLine(
  read: { available?: boolean; enrollment: { isOpen: boolean; note: string | null } } | null | undefined,
): string | null {
  if (!read || read.enrollment.isOpen) return null
  return read.enrollment.note?.trim() || NOT_TAKING_CHAPTERS
}
