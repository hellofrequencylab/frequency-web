/** Contact-level CRM work only. An open task is not proof a specific conversation was answered. */
export type LeadActivity = 'Needs an owner' | 'Assigned' | 'Complete' | 'No tasks'
type TaskSignal = { contact_id: string | null; status: string; assignee_profile_id: string | null }

export function summarizeLeadActivity(contactIds: string[], tasks: TaskSignal[]): Record<string, LeadActivity> {
  const statuses = new Map<string, LeadActivity>(contactIds.map(id => [id,'No tasks']))
  for (const task of tasks) {
    const id = task.contact_id
    if (!id || !statuses.has(id)) continue
    const existing = statuses.get(id)
    if (task.status === 'done' && existing === 'No tasks') statuses.set(id, 'Complete')
    if (task.status === 'open' || task.status === 'doing') {
      if (!task.assignee_profile_id) statuses.set(id,'Needs an owner')
      else if (existing !== 'Needs an owner') statuses.set(id,'Assigned')
    }
  }
  return Object.fromEntries(statuses)
}
