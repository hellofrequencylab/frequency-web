// PROJECT STATUS AND DATES (owner ruling 2026-12-01 23:01Z: Active, Deferred or Done, plus an automatic
// Overdue; ADR-2001, LIVE-2652, replacing the On track / At risk / Blocked / Done of SCAN-1417). PURE: no
// IO, safe on the client and the server. The columns live on space_plans (start_on, due_on, status;
// migrations 20270346900000 and 20270346960000). Overdue is never stored: an Active project is overdue
// when its due day has passed.

export const PROJECT_STATUSES = ['active', 'deferred', 'done'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  active: 'Active',
  deferred: 'Deferred',
  done: 'Done',
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** A stored status, or active for anything else: the column's own default, and what the retired
 *  on_track, at_risk and blocked (20270346900000) all became, so a row read before the migration
 *  shows the same as one read after it. */
export function projectStatus(value: unknown): ProjectStatus {
  return PROJECT_STATUSES.includes(value as ProjectStatus) ? (value as ProjectStatus) : 'active'
}

/** A YYYY-MM-DD day key, or null for anything that is not one. */
export function projectDay(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const day = value.slice(0, 10)
  return DAY_RE.test(day) ? day : null
}

/** True when the due day has passed and the project is Active (a Deferred or Done one is never
 *  overdue). `todayKey` is the viewer's YYYY-MM-DD in the Space's time zone; a project due today is
 *  not overdue yet. */
export function isProjectOverdue(
  plan: { dueOn?: string | null; status?: string | null } | null | undefined,
  todayKey: string,
): boolean {
  const due = projectDay(plan?.dueOn)
  if (!due || !DAY_RE.test(todayKey)) return false
  return projectStatus(plan?.status) === 'active' && due < todayKey
}
