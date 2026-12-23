'use client'

import { useState, type ReactNode } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'

interface MemberRow {
  name: string
  plan: string
  status: 'active' | 'waitlist' | 'past_due'
  row: ReactNode
}

// Keep the server-rendered actions and send only the display fields needed for filtering.
export function MembershipTable({ rows }: { rows: MemberRow[] }) {
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('')
  const failed = rows.filter(row => row.status === 'past_due').length
  const query = search.trim().toLowerCase()
  const shown = rows.filter(row =>
    (!status || row.status === status) &&
    [row.name, row.plan].some(text => text.toLowerCase().includes(query)),
  )
  return (
    <>
      {failed > 0 && (
        <div className="mb-4 space-y-3 rounded-card border border-border bg-surface p-4">
          <strong>{failed} {failed === 1 ? 'payment needs' : 'payments need'} attention</strong>
          <p className="t2">Members keep access during payment retries. Ask them to update their card through the Stripe email. Starting a new plan could charge them twice.</p>
          <Button type="button" variant="secondary" size="md" aria-pressed={status === 'past_due'}
            onClick={() => { setSearch(''); setStatus(status === 'past_due' ? '' : 'past_due') }}>
            {status === 'past_due' ? 'Show all members' : 'Review failed payments'}
          </Button>
        </div>
      )}
      {(rows.length > 1 || search || status) && (
        <div className="row wrap">
          <div className="flex-1 min-w-48">
            <Input type="search" aria-label="Find a member or plan" placeholder="Find a member or plan"
              value={search} onChange={event => setSearch(event.currentTarget.value)} />
          </div>
          <Select value={status} aria-label="Membership status" wrapperClassName="w-auto"
            onChange={event => setStatus(event.currentTarget.value)} emptyLabel="All statuses"
            options={[
              { value: 'active', label: 'Active' },
              { value: 'waitlist', label: 'Waitlist' },
              { value: 'past_due', label: 'Payment failed' },
            ]} />
          {(search || status) && (
            <Button type="button" variant="ghost" size="sm" onClick={() => { setSearch(''); setStatus('') }}>
              Clear filters
            </Button>
          )}
          <span role="status" className="meta">{(query || status) && `${shown.length} of ${rows.length} shown`}</span>
        </div>
      )}
      {!!shown.length && <p className="my-2 text-meta text-muted sm:hidden">Scroll the table sideways for status and actions.</p>}
      <div className="panel tbl-wrap" tabIndex={0} role="region" aria-label="Members">
        <table className="tbl">
          <thead>
            <tr>
              <th>Member</th>
              <th>Plan</th>
              <th>Joined</th>
              <th>Renews</th>
              <th>Status</th>
              <th><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.length ? shown.map(member => member.row) : (
              <tr>
                <td className="t1" colSpan={6}>
                  {rows.length ? 'No members match these filters.' : 'No members yet. When someone joins one of your plans, they show here.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  )
}
