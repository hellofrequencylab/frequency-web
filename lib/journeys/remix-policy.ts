// WHO MAY REMIX A JOURNEY (owner 2026-12-01, "open source" remixing).
//
// Remixing is how the community library grows: a member copies a Journey, makes it theirs, and the
// copy carries a credit line back to the original. The rules:
//   - Core Courses and Frequency's own Journeys (isHouseProgram) are NEVER remixed.
//   - Free and community Journeys are open to remix by default.
//   - Paid Space Journeys (sold, or behind a member tier) are CLOSED by default. The owner may open
//     them, and `setting` carries that choice once the switch lands (null today = the default).
//
// 'full' copies everything. 'outline' copies the weeks, titles and practice links but not the lesson
// text or media (copyItemTree includeBodies=false). 'off' means no Remix button and forkPlan refuses.
// Pure, so the page (which hides the button) and forkPlan (which refuses) read one rule.

export type RemixMode = 'off' | 'outline' | 'full'

export const REMIX_MODES: readonly RemixMode[] = ['off', 'outline', 'full']

export function isRemixMode(v: unknown): v is RemixMode {
  return typeof v === 'string' && (REMIX_MODES as readonly string[]).includes(v)
}

export function remixModeFor(input: {
  /** A Core Course or one of Frequency's own Journeys. */
  house: boolean
  /** Sold (an active product) or gated to a member tier. */
  paid: boolean
  /** The owner's own choice, when they made one. Null or unknown = the default for its kind. */
  setting?: string | null
}): RemixMode {
  if (input.house) return 'off'
  if (isRemixMode(input.setting)) return input.setting
  return input.paid ? 'off' : 'full'
}
