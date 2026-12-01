// PROJECT STATUS AND DATES (owner 2026-12-01: the owner picks On track, At risk, Blocked or Done, plus an
// automatic Overdue flag; ADR-2001, SCAN-1414). PURE: no IO, safe on the client and the server.
// The columns live on space_plans (start_on, due_on, status; migration 20270346900000). Overdue is
// never stored: a project is overdue when its due day has passed and it is not Done.

export const PROJECT_STATUSES = ['on_track', 'at_risk', 'blocked', 'done'] as const
export type ProjectStatus = (typeof PROJECT_STATUSES)[number]

export const PROJECT_STATUS_LABELS: Record<ProjectStatus, string> = {
  on_track: 'On track',
  at_risk: 'At risk',
  blocked: 'Blocked',
  done: 'Done',
}

const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** A stored status, or on_track for anything else (the column's own default). */
export function projectStatus(value: unknown): ProjectStatus {
  return PROJECT_STATUSES.includes(value as ProjectStatus) ? (value as ProjectStatus) : 'on_track'
}

/** A YYYY-MM-DD day key, or null for anything that is not one. */
export function projectDay(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const day = value.slice(0, 10)
  return DAY_RE.test(day) ? day : null
}

/** True when the due day has passed and the project is not Done. `todayKey` is the viewer's
 *  YYYY-MM-DD in the Space's time zone; a project due today is not overdue yet. */
export function isProjectOverdue(
  plan: { dueOn?: string | null; status?: string | null } | null | undefined,
  todayKey: string,
): boolean {
  const due = projectDay(plan?.dueOn)
  if (!due || !DAY_RE.test(todayKey)) return false
  return projectStatus(plan?.status) !== 'done' && due < todayKey
}
