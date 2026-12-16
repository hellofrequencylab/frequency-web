// WHO WORKS THE TRIAGE DESK (Projects redesign build brief 2026-12-15, step 5): Space Admins and
// Editors. A Collaborator (the `viewer` seat) neither sees the desk nor files a request (owner ruling
// 2026-12-15). One function, so the page that draws the tab and the actions that answer a request
// cannot disagree.

/** May this seat see Triage and answer or file a request? */
export function mayTriage(role: string | null | undefined, isAdmin: boolean): boolean {
  return isAdmin || role === 'admin' || role === 'editor'
}

/** The tab's words: "Triage" when the desk is clear, "Triage · 3" when requests wait. */
export function triageTabLabel(waiting: number): string {
  return waiting > 0 ? `Triage · ${waiting}` : 'Triage'
}
