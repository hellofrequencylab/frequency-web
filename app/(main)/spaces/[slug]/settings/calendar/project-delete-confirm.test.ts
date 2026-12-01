import { describe, expect, it, vi } from 'vitest'
import { askDeleteProject, DELETE_DEAL_TOO_CONFIRM, DELETE_PROJECT_CONFIRM } from './project-delete-confirm'

// Delete forever (owner 2026-12-01): one question for a project, a second only when it carries a deal.
describe('askDeleteProject', () => {
  it('backs out when the first question is cancelled', () => {
    const confirm = vi.fn(() => false)
    expect(askDeleteProject(true, confirm)).toBeNull()
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('asks once for a project with no deal', () => {
    const confirm = vi.fn(() => true)
    expect(askDeleteProject(false, confirm)).toEqual({ withDeal: false })
    expect(confirm).toHaveBeenCalledWith(DELETE_PROJECT_CONFIRM)
    expect(confirm).toHaveBeenCalledTimes(1)
  })

  it('asks about the deal too, and keeps it on Cancel', () => {
    const confirm = vi.fn((m: string) => m === DELETE_PROJECT_CONFIRM)
    expect(askDeleteProject(true, confirm)).toEqual({ withDeal: false })
    expect(confirm).toHaveBeenCalledWith(DELETE_DEAL_TOO_CONFIRM)
  })

  it('deletes the deal too on OK', () => {
    expect(askDeleteProject(true, () => true)).toEqual({ withDeal: true })
  })
})
