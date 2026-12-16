import { describe, expect, it } from 'vitest'
import { mayChangeTodo, workSeat } from './work-seat'

describe('work seats', () => {
  it('seats Admins and Editors on the team, a viewer as a Collaborator, and nobody else', () => {
    expect(workSeat({ canEditProfile: true, role: 'admin' })).toBe('team')
    expect(workSeat({ canEditProfile: true, role: 'editor' })).toBe('team')
    expect(workSeat({ canEditProfile: false, role: 'viewer' })).toBe('collaborator')
    expect(workSeat({ canEditProfile: false, role: null })).toBeNull()
  })

  it('lets the team move any to-do and a Collaborator only their own', () => {
    expect(mayChangeTodo('team', 'a', 'b')).toBe(true)
    expect(mayChangeTodo('collaborator', 'a', 'a')).toBe(true)
    expect(mayChangeTodo('collaborator', 'a', 'b')).toBe(false)
    expect(mayChangeTodo('collaborator', 'a', null)).toBe(false)
    expect(mayChangeTodo('collaborator', null, null)).toBe(false)
    expect(mayChangeTodo(null, 'a', 'a')).toBe(false)
  })
})
