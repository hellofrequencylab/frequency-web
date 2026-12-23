import { beforeEach, describe, expect, it, vi } from 'vitest'

// MOCKED: the session, the stored receipt and Mindmap Studio's own resolver. This proves what each
// viewer is told about where a to-do came from, and that the to-do is never tied to the map's life.
const world = vi.hoisted(() => ({
  me: 'sender' as string | null,
  receipt: null as null | 'failed' | { profileId: string | null; sourceRef: string | null; detachedAt: string | null },
  resolves: true,
  asked: [] as [string, string][],
}))
vi.mock('@/lib/auth', () => ({ getMyProfileId: async () => world.me }))
vi.mock('@/lib/crm/tasks', () => ({
  getMindmapHandoffForTask: async () => world.receipt === null || world.receipt === 'failed' ? world.receipt : { key: 'k', taskId: 'task-1', spaceId: 's1', ...world.receipt },
}))
vi.mock('@/lib/mindmap-studio/task-handoff', () => ({
  resolveTaskSource: async (profileId: string, ref: string) => {
    world.asked.push([profileId, ref])
    return world.resolves ? { status: 'ok', label: 'Venue', href: '/apps/mindmap-studio' } : { status: 'unavailable' }
  },
}))

import { mindmapTaskSource } from './mindmap-task-source'

const ref = 'mindmap-studio:44444444-4444-4444-8444-444444444444:n1'
beforeEach(() => { Object.assign(world, { me: 'sender', receipt: { profileId: 'sender', sourceRef: ref, detachedAt: null }, resolves: true, asked: [] }) })

describe('where a to-do came from', () => {
  it('links the sender back to their own branch', async () => {
    expect(await mindmapTaskSource('task-1')).toEqual({ state: 'linked', label: 'Venue', href: '/apps/mindmap-studio' })
    expect(world.asked).toEqual([['sender', ref]])
  })
  it('tells a teammate only that it came from a private map, and never resolves the reference for them', async () => {
    world.me = 'teammate'
    expect(await mindmapTaskSource('task-1')).toEqual({ state: 'private' })
    world.me = null
    expect(await mindmapTaskSource('task-1')).toEqual({ state: 'private' })
    expect(world.asked).toEqual([])
  })
  it('reads as detached once the map or the branch is gone: the to-do stays', async () => {
    world.resolves = false
    expect(await mindmapTaskSource('task-1')).toEqual({ state: 'detached' })
  })
  it('reads as detached for everyone once the sender\'s account is erased', async () => {
    world.receipt = { profileId: null, sourceRef: null, detachedAt: '2026-12-21T00:00:00Z' }
    for (const viewer of ['sender', 'teammate']) {
      world.me = viewer
      expect(await mindmapTaskSource('task-1')).toEqual({ state: 'detached' })
    }
    expect(world.asked).toEqual([])
  })
  it('says nothing for an ordinary to-do or an unreadable receipt', async () => {
    world.receipt = null
    expect(await mindmapTaskSource('task-1')).toBeNull()
    world.receipt = 'failed'
    expect(await mindmapTaskSource('task-1')).toBeNull()
  })
})
