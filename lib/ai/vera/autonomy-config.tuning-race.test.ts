import { beforeEach, describe, expect, it, vi } from 'vitest'

// SEC-070: two staff saving Vera's autonomy tuning at once. One turns a send category OFF while the other
// saves caps; the caps save must not merge over the old value and turn the category back ON. The fake row
// lets a second save land between the first save's read and its write, exactly the race Aikido flagged.

vi.mock('server-only', () => ({}))

const store: { value: string | null; readError: boolean; beforeFirstWrite: (() => void) | null } = {
  value: null,
  readError: false,
  beforeFirstWrite: null,
}

function table() {
  const filters: Record<string, unknown> = {}
  let patch: Record<string, unknown> | null = null
  const api = {
    select: () => api,
    eq: (k: string, v: unknown) => ((filters[k] = v), api),
    maybeSingle: async () =>
      store.readError ? { data: null, error: { message: 'down' } } : { data: store.value === null ? null : { value: store.value }, error: null },
    insert: async (row: { value: string }) => {
      if (store.value !== null) return { error: { code: '23505', message: 'duplicate' } }
      store.value = row.value
      return { error: null }
    },
    update: (p: Record<string, unknown>) => ((patch = p), api),
    then: (resolve: (v: unknown) => unknown) => {
      if (store.beforeFirstWrite) {
        const race = store.beforeFirstWrite
        store.beforeFirstWrite = null
        race()
      }
      const hit = store.value !== null && 'value' in filters && filters.value === store.value
      if (hit && patch) store.value = patch.value as string
      return Promise.resolve(resolve({ data: hit ? [{ key: 'vera_autonomy' }] : [], error: null }))
    },
  }
  return api
}

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => ({ from: () => table() }) }))

const { saveAutonomyTuning } = await import('./autonomy-config')
const stored = () => JSON.parse(store.value ?? '{}')

beforeEach(() => {
  store.value = JSON.stringify({
    categories: { playbook_email: true, intro_email: true },
    caps: { recipientPerDay: 1, platformPerHour: 20, platformPerDay: 100 },
    anomaly: { bounceComplaintRate: 0.1, sampleSize: 25 },
  })
  store.readError = false
  store.beforeFirstWrite = null
})

describe('saveAutonomyTuning — two saves at once (SEC-070)', () => {
  it('a caps save racing a category switch-off keeps the category OFF', async () => {
    // Between the caps save's read and its write, another operator turns playbook emails off.
    store.beforeFirstWrite = () => {
      const now = stored()
      now.categories.playbook_email = false
      store.value = JSON.stringify(now)
    }
    await saveAutonomyTuning({ caps: { recipientPerDay: 3, platformPerHour: 20, platformPerDay: 100 } }, 'staff-2')
    expect(stored().categories.playbook_email).toBe(false)
    expect(stored().caps.recipientPerDay).toBe(3)
  })

  it('a save with nothing racing writes once', async () => {
    await saveAutonomyTuning({ categories: { intro_email: false } }, 'staff-1')
    expect(stored().categories).toEqual({ playbook_email: true, intro_email: false })
  })

  it('a first save with no row yet inserts the merged defaults', async () => {
    store.value = null
    await saveAutonomyTuning({ categories: { playbook_email: true } }, 'staff-1')
    expect(stored().categories).toEqual({ playbook_email: true, intro_email: false })
  })

  it('an unreadable row refuses the save instead of writing defaults over it', async () => {
    const before = store.value
    store.readError = true
    await expect(saveAutonomyTuning({ caps: { recipientPerDay: 9, platformPerHour: 20, platformPerDay: 100 } }, 'staff-1')).rejects.toThrow()
    expect(store.value).toBe(before)
  })
})
