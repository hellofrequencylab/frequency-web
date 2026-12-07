// LAUNCH SCHOOL (owner 2026-12-07): Frequency's free self-paced courses that double as onboarding, and the public
// "businesses launched" count. PURE: the page, the home stat, the llms routes and the tests all read it.
//
// WHAT COUNTS (owner card 2026-12-07, "101 done + launch finished"): a business counts once its owner has finished
// Launch 101 AND their launch on Frequency is done (space_launch.completed_at). One per Space. The count itself is
// the SQL function public_launch_school_count() (migration 20270348700000), so the rule lives in one place.
//
// WHERE IT SHOWS (owner card 2026-12-07): /launch-school and a stat on the home page, hidden until it reaches
// LAUNCH_COUNT_FLOOR, so a small early number never reads as a weak one.

export const LAUNCH_SCHOOL_NAME = 'Launch School'
export const LAUNCH_SCHOOL_PATH = '/launch-school'

/** The courses, in order. Slugs are the Journeys' (scripts/seed-frequency-hq-launch.mts). */
export const LAUNCH_SCHOOL_COURSES = [
  { slug: 'launch-101', level: '101', name: 'Get open', line: 'Five short steps from an idea to open on Frequency.' },
  { slug: 'launch-102', level: '102', name: 'Get going', line: 'Your first month: a first gathering, a reason to come back, getting paid.' },
] as const

/** The course whose finish counts toward "businesses launched". */
export const LAUNCH_COUNT_COURSE = 'launch-101'

/** Below this the count stays hidden everywhere. */
export const LAUNCH_COUNT_FLOOR = 10

/** The number to show, or null when it should stay hidden (unread, or under the floor). */
export function shownLaunchCount(n: number | null): number | null {
  return typeof n === 'number' && Number.isFinite(n) && n >= LAUNCH_COUNT_FLOOR ? Math.floor(n) : null
}
