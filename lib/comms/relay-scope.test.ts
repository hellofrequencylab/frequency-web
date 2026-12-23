import { expect, it, vi } from 'vitest'
import { getWorkspaceThread } from './workspace'

const reads = vi.hoisted(() => ({ table: vi.fn(), filter: vi.fn(), hydrate: vi.fn() }))
vi.mock('@/lib/comms/inbound', () => ({ healMissingBodies: reads.hydrate }))
vi.mock('@/lib/comms/inbound-attachments', () => ({ healMissingAttachments: reads.hydrate }))
vi.mock('@/lib/email', () => ({ findReceivedEmailIdByMessageId: reads.hydrate }))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      reads.table(table)
      const query = {
        select() { return query },
        eq(key: string, value: string) { reads.filter(key, value); return query },
        // A mismatched row is returned deliberately so the app-level check also has to hold.
        maybeSingle() { return { data: { id: 'thread', space_id: 'foreign' } } },
      }
      return query
    },
  }),
}))

it('scopes the header query before reading a foreign transcript or recovering any attachments', async () => {
  const id = '00000000-0000-4000-8000-000000000037'
  expect(await getWorkspaceThread(id, { spaceId: 'ours' })).toBeNull()
  expect(reads.filter).toHaveBeenCalledWith('space_id', 'ours')
  expect(reads.table.mock.calls).toEqual([['comms_conversations']])
  expect(reads.hydrate).not.toHaveBeenCalled()
})
