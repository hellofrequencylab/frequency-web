import { SPACE_FUNCTIONS, spaceFunctionAccess } from '@/lib/spaces/functions'
import type { listInvitationHistory } from '@/lib/spaces/invites'
import { inviteeLabel } from '@/lib/spaces/invites-shared'

const roles = { viewer: 'Collaborator', editor: 'Editor', moderator: 'Moderator', admin: 'Admin' }
type Role = keyof typeof roles

export function TeamAccessPreview({ space, history }: {
  space: Parameters<typeof spaceFunctionAccess>[0]
  history: Awaited<ReturnType<typeof listInvitationHistory>>
}) {
  return <div className="mt-4 divide-y divide-border rounded-card border border-border bg-surface px-4 text-body-sm text-text">
    <details className="py-2">
      <summary className="cursor-pointer py-3 font-semibold">Preview team permissions</summary>
      <p className="mb-3 text-muted">Choose a role to see which tools your current settings allow. Individual actions and plan limits still apply. Nothing changes here.</p>
      {(Object.keys(roles) as Role[]).map(role => {
        const allowed = SPACE_FUNCTIONS.filter(tool => spaceFunctionAccess(space, tool.key, role))
        return <details key={role} className="mb-2 rounded-control bg-surface-elevated px-3">
          <summary className="cursor-pointer py-3">{roles[role]} · {allowed.length} of {SPACE_FUNCTIONS.length} tools</summary>
          <ul className="grid gap-1 pb-3 sm:grid-cols-2">
            {SPACE_FUNCTIONS.map(tool => <li key={tool.key}>
              <span className={allowed.includes(tool) ? 'font-semibold text-primary-strong' : 'text-muted'}>{allowed.includes(tool) ? 'Yes' : 'No'}</span> · {tool.label}
            </li>)}
          </ul>
        </details>
      })}
    </details>
    <details className="py-2">
      <summary className="cursor-pointer py-3 font-semibold">Invitation history</summary>
      {!history ? <p role="status">Could not load invitations. Refresh to try again.</p> : !history.length ? <p>No invitations yet.</p> : <>
        <p className="text-muted">Showing up to 20 recent invitations.</p>
        <ul className="divide-y divide-border">{history.map(item => <li className="flex flex-wrap justify-between gap-2 py-3" key={item.id}>
          <div className="min-w-0 break-all">{inviteeLabel(item)}<p className="text-meta text-muted">{roles[item.role]} · <time dateTime={item.createdAt}>{item.createdAt.slice(0,10)}</time></p></div>
          <strong className="capitalize">{item.state}</strong>
        </li>)}</ul>
      </>}
    </details>
  </div>
}
