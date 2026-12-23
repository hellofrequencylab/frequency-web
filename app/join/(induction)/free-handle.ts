import { randomInt } from 'crypto'
import { NOT_FINISHED } from '@/lib/onboarding/join-copy'

// A HANDLE TAKEN WHILE THE LINK WAS IN THE INBOX (LIVE-4647). Finishing by email happens minutes or days
// after the handle was picked, on a page with nowhere to pick another, and the shorter entry never asks for
// one at all: it makes it from the name. So a clash there finishes with a number on the end, which the
// member can change in their profile, instead of refusing the account.

export const HANDLE_TAKEN = 'That handle was just taken. Go back and choose another.'

const isTaken = (err: unknown) => err instanceof Error && err.message === HANDLE_TAKEN

/** What to tell a member when finishing failed: a taken handle by name, anything else in one plain line. */
export const finishProblem = (err: unknown) => (isTaken(err) ? HANDLE_TAKEN : NOT_FINISHED)

/** Run `write` with `handle`, and again with a number added while the only thing wrong is that it is taken.
 *  Every other failure is thrown as it came. */
export async function withFreeHandle(handle: string, write: (handle: string) => Promise<void>, number = () => randomInt(100, 10_000)): Promise<void> {
  for (let tries = 0; ; tries++) {
    try {
      // Handles stop at 30 characters, so the name gives way to the number.
      return await write(tries === 0 ? handle : `${handle.trim().slice(0, 26)}${number()}`)
    } catch (err) {
      if (!isTaken(err) || tries >= 4) throw err
    }
  }
}
