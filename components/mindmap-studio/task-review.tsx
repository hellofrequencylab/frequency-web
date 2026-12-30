'use client'

import { useState } from 'react'
import { observe } from '@/lib/analytics/observe'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { removeToDoAction, sendToDoAction } from '@/app/(main)/apps/mindmap-studio/actions'
import type { ReviewBranch } from '@/lib/mindmap-studio/task-review'

type Row =
  | { status: 'idle' | 'sending' }
  | { status: 'created' | 'duplicate' | 'held' }
  /** Undo in flight, done, or answered with a reason the to-do is still there. */
  | { status: 'removing' | 'removed' }
  | { status: 'stays'; message: string }
  | { status: 'error'; reason: 'denied' | 'changed' | 'title' | 'space' | 'unavailable'; message: string }
const idle: Row = { status: 'idle' }
/** What each answer means, in the member's words. Only `created` and `duplicate` say a to-do exists. */
export const outcome = {
  created: 'Sent. This to-do was added once.',
  duplicate: 'Already sent. Nothing was added twice.',
  held: 'Not sent. Sending is not switched on yet, so no to-do was created. Your wording is ready for when it is.',
  offline: 'Could not reach Mindmap Studio. Nothing was sent twice. Try again.',
  removed: 'Removed. The to-do is no longer in that Calendar. You can send this branch again.',
  noSpace: 'You have no Space to send to yet. To-dos go to the Calendar of a Space where you are on the Team. Ask an owner or admin to add you, or create a Space.',
} as const

/** Review the branches of one saved map and send the ones you choose as to-dos, one at a time.
 * Every control is a native field or button inside its own form: Tab moves between them and
 * Enter in a title sends that row. */
export function TaskReview({ profileId, map, branches, focus, connected, spaces }: {
  profileId: string
  map: { slot: number; mapId: string; title: string }
  branches: ReviewBranch[]
  /** The branch the member came from in the studio, if any. Its title field takes focus. */
  focus?: string
  /** False while Path A's receiver is not wired. The screen says so before anything is pressed. */
  connected: boolean
  /** The Spaces whose Calendar this member may add to, checked on the server. When given, the
   * member must pick one and confirm before anything can be sent: a Space is never guessed. One
   * Space arrives already selected and still needs the confirmation. */
  spaces?: { id: string; name: string }[]
}) {
  const [rows, setRows] = useState<Record<string, Row>>({})
  const [spaceId, setSpaceId] = useState(spaces?.length === 1 ? spaces[0].id : '')
  const [confirmed, setConfirmed] = useState(false)
  const chosen = spaces?.find(s => s.id === spaceId)
  const ready = spaces === undefined || (!!chosen && confirmed)
  const set = (id: string, row: Row) => setRows(old => ({ ...old, [id]: row }))
  const stopped = Object.values(rows).find(r => r.status === 'error' && (r.reason === 'denied' || r.reason === 'changed'))
  const here = '/apps/mindmap-studio/to-dos?map=' + map.slot

  async function send(id: string, title: string) {
    if (rows[id]?.status === 'sending' || !ready) return
    set(id, { status: 'sending' })
    try {
      const reply = await sendToDoAction(profileId, { slot: map.slot, mapId: map.mapId, ideaId: id, title, ...(chosen ? { spaceId: chosen.id } : {}) })
      if (reply.type === 'sent' && reply.status === 'created') {
        observe('calendar_handoff', { tool: 'maps' }, { surface: 'tools', path: '/apps/mindmap-studio/to-dos' })
      }
      set(id, reply.type === 'sent' ? { status: reply.status } : { status: 'error', reason: reply.reason, message: reply.message })
    } catch {
      set(id, { status: 'error', reason: 'unavailable', message: outcome.offline })
    }
  }

  async function undo(id: string) {
    if (rows[id]?.status === 'removing') return
    set(id, { status: 'removing' })
    try {
      const reply = await removeToDoAction(profileId, { slot: map.slot, mapId: map.mapId, ideaId: id })
      set(id, reply.type === 'removed' ? { status: 'removed' }
        : reply.type === 'kept' ? { status: 'stays', message: reply.message }
          : reply.reason === 'denied' || reply.reason === 'changed' ? { status: 'error', reason: reply.reason, message: reply.message }
            : { status: 'stays', message: reply.message })
    } catch {
      set(id, { status: 'stays', message: outcome.offline })
    }
  }

  return (
    <section aria-label={'To-dos from ' + map.title} className="space-y-4">
      <p className="text-body-sm text-muted">
        Only the title you approve here is sent, with a reference that only you can open. Notes, links and the rest of the map stay private.
      </p>
      {!connected && <p role="status" className="rounded-card border border-border bg-surface p-4 text-body-sm">
        Sending is not switched on yet. You can check your wording now. Nothing will be created until it is.
      </p>}
      {spaces !== undefined && (spaces.length === 0
        ? <p role="status" className="rounded-card border border-border bg-surface p-4 text-body-sm">{outcome.noSpace}</p>
        : <fieldset className="space-y-3 rounded-card border border-border bg-surface p-4">
          <legend className="text-body-sm font-semibold">Where these to-dos go</legend>
          <label className="block text-meta" htmlFor="todo-space">Space whose Calendar gets them</label>
          <Select id="todo-space" name="space" required value={spaceId} emptyLabel={spaces.length > 1 ? 'Choose a Space' : undefined}
            options={spaces.map(s => ({ value: s.id, label: s.name }))}
            onChange={e => { setSpaceId(e.target.value); setConfirmed(false) }} />
          <p role="status" className="text-body-sm">
            {chosen ? <>New to-dos in {chosen.name} are assigned to you with no due date. You can set a date in Calendar.</> : 'Choose a Space to review the destination.'}
          </p>
          <Checkbox name="confirm-space" checked={confirmed} disabled={!chosen} onChange={e => setConfirmed(e.target.checked)}
            label={chosen ? 'Yes, add my to-dos to the Calendar of ' + chosen.name : 'Yes, add my to-dos to this Calendar'}
            hint="Its team can see each title you send. Nothing else from your map goes with it." />
        </fieldset>)}
      {stopped && stopped.status === 'error' && <div role="alert" className="space-y-3 rounded-card border border-border-strong bg-surface p-4 text-body-sm">
        <p>{stopped.message}</p>
        {stopped.reason === 'changed'
          ? <Button asChild variant="secondary" size="sm"><Link href={here}>Reload this map</Link></Button>
          : <Button asChild variant="secondary" size="sm"><Link href="/sign-in">Sign in again</Link></Button>}
      </div>}
      <ul className="space-y-3">
        {branches.map(branch => {
          const row = rows[branch.id] ?? idle
          const field = 'todo-title-' + branch.id
          const note = 'todo-note-' + branch.id
          const done = row.status === 'created' || row.status === 'duplicate'
          return (
            <li key={branch.id} className="min-w-0 rounded-card bg-surface p-4" style={{ marginLeft: Math.min(4, branch.depth - 1) * 16 }}>
              <form className="space-y-2" aria-busy={row.status === 'sending' || undefined} onSubmit={e => {
                e.preventDefault()
                void send(branch.id, String(new FormData(e.currentTarget).get('title') ?? ''))
              }}>
                <p className="text-meta text-muted [overflow-wrap:anywhere]">Branch: {branch.label} · under {branch.under}</p>
                <label className="block text-meta" htmlFor={field}>To-do title for {branch.label}</label>
                <div className="flex flex-wrap items-start gap-2">
                  <Input id={field} name="title" defaultValue={branch.label} maxLength={100} required autoFocus={focus === branch.id}
                    aria-describedby={note} aria-invalid={row.status === 'error' && row.reason === 'title' ? true : undefined}
                    className="min-w-0 flex-1" onChange={() => { if (row.status !== 'idle' && row.status !== 'sending') set(branch.id, idle) }} />
                  <Button type="submit" variant={done ? 'secondary' : 'primary'} loading={row.status === 'sending'} disabled={!ready || undefined}
                    aria-label={(row.status === 'error' ? 'Try again: send to-do for ' : 'Send to-do for ') + branch.label}>
                    {row.status === 'error' ? 'Try again' : 'Send to-do'}
                  </Button>
                  {(done || row.status === 'removing') && <Button type="button" variant="ghost" loading={row.status === 'removing'}
                    aria-label={'Undo: remove the to-do for ' + branch.label} onClick={() => void undo(branch.id)}>
                    Undo
                  </Button>}
                </div>
                <p id={note} className="min-h-5 text-body-sm" role={row.status === 'error' ? 'alert' : 'status'}>
                  {row.status === 'sending' ? 'Sending…'
                    : row.status === 'removing' ? 'Removing…'
                      : row.status === 'error' || row.status === 'stays' ? row.message
                        : row.status === 'idle' ? (ready ? '' : spaces?.length ? 'Choose a Space above and confirm it to send.' : '')
                          : outcome[row.status]}
                </p>
              </form>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
