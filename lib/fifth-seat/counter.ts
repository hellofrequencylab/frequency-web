import 'server-only'

// THE COUNTER AND WHO SAT NEXT TO YOU (seam: package FS-09 fills this file in; the signatures are the contract).
//
// The page shows a count of reserved seats once COUNTER_FLOOR real people have reserved, and nothing before
// that. Each holder also sees the people who reserved through their own link, as those profiles show them.

import type { SeatPersonCard } from './core'

export interface SatNextTo {
  /** People who reserved through this holder's link and still hold a seat, first in line first. */
  people: SeatPersonCard[]
  /** How many more did the same but keep their profile out of the directory: counted, never named. */
  unnamed: number
}

/** The number the page may show for this many real reservations: null below the floor. */
export function counterValue(realCount: number): number | null {
  void realCount
  return null
}

/** The count for the public page: real people only, null below the floor. */
export async function publicSeatCount(): Promise<number | null> {
  return null
}

/** Who reserved through this person's own link. */
export async function satNextTo(profileId: string): Promise<SatNextTo> {
  void profileId
  return { people: [], unnamed: 0 }
}
