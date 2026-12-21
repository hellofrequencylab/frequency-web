import { beforeEach, expect, it, vi } from 'vitest'
import { rememberFacts } from './memory'

const state = vi.hoisted(() => ({
  granted: true,
  epoch: 'initial',
  error: '',
  writes: [] as (string | undefined)[],
  contextReads: 0,
}))
vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: () => ({
    from(table: string) {
      if (table === 'vera_memory_epochs' && state.error === 'restricted') throw Error('Table not exposed')
      return {
        select() { return this },
        eq() { return this },
        order() { return this },
        limit() {
          if (table === 'vera_memory_epochs') {
            return state.error ? { error: { code: state.error } } : { data: [{ epoch: state.epoch }] }
          }
          return this
        },
        async maybeSingle() {
          if (table === 'consent_records') return { data: { granted: state.granted } }
          if (table !== 'ai_member_context') throw Error('unexpected table')
          state.contextReads++
          state.epoch = 'replacement'
          return { data: null }
        },
        async upsert(row: { write_epoch?: string }) {
          state.writes.push(row.write_epoch)
          if (row.write_epoch !== state.epoch) return { error: { code: '40001' } }
          return { count: 1 }
        },
      }
    },
  }),
}))

const save = () => rememberFacts('member', { goals: ['paint'] })
beforeEach(() => {
  Object.assign(state, { granted: true, epoch: 'initial', error: '', writes: [], contextReads: 0 })
})
it('binds a first save to the choice before the context read even after re-enabling', async () => {
  expect((await save()).ok).toBe(false)
  expect((await save()).ok).toBe(true)
  expect(state.writes).toEqual(['initial', 'replacement'])
})
it('rejects an uncertain generation before reading any personal details', async () => {
  state.error = '42501'
  expect((await save()).ok).toBe(false)
  expect(state.contextReads).toBe(0)
  expect(state.writes).toEqual([])
})
it('keeps the consent ledger authoritative before the version table is available', async () => {
  state.error = 'PGRST205'
  state.granted = false
  expect((await save()).ok).toBe(false)
  expect(state.contextReads).toBe(0)
  state.granted = true
  expect((await save()).ok).toBe(false)
  expect(state.writes).toEqual([undefined])
})

it('still checks consent with a restricted client and cannot reuse a prior version', async () => {
  state.error = 'restricted'
  state.granted = false
  expect((await save()).ok).toBe(false)
  expect(state.contextReads).toBe(0)
  expect(state.writes).toEqual([])
  state.granted = true
  expect((await save()).ok).toBe(false)
  expect(state.writes).toEqual([null])
})
