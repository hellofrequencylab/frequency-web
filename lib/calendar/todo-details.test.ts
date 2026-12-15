import { describe, expect, it } from 'vitest'
import { groupTodos, splitTodoTitle, todoDetails } from './todo-details'

describe('todoDetails', () => {
  it('splits a description from its link lines and names each link by its label', () => {
    const d = todoDetails(
      'Read it as a buyer would.\nSales page: https://frequencylocal.com/courses/business-of-community\nhttps://instagram.com/frequency',
    )
    expect(d.lines).toEqual([[{ text: 'Read it as a buyer would.' }]])
    expect(d.links).toEqual([
      { href: 'https://frequencylocal.com/courses/business-of-community', label: 'Sales page' },
      { href: 'https://instagram.com/frequency', label: 'Instagram @frequency' },
    ])
  })

  it('links an address inside a sentence and leaves the full stop outside it', () => {
    const d = todoDetails('See https://example.com/a. Then reply.')
    expect(d.lines).toEqual([[{ text: 'See ' }, { text: 'https://example.com/a', href: 'https://example.com/a' }, { text: '. Then reply.' }]])
    expect(d.links).toEqual([])
  })

  it('drops a repeated link, names a bare one by its host, and never links a script address', () => {
    const d = todoDetails('A: https://a.com/x\nB: https://a.com/x\nhttps://docs.example.org/guide\njavascript:alert(1)')
    expect(d.links).toEqual([
      { href: 'https://a.com/x', label: 'A' },
      { href: 'https://docs.example.org/guide', label: 'docs.example.org/guide' },
    ])
    expect(d.lines).toEqual([[{ text: 'javascript:alert(1)' }]])
  })

  it('is empty for no notes', () => {
    expect(todoDetails(null)).toEqual({ lines: [], links: [] })
    expect(todoDetails('  \n ')).toEqual({ lines: [], links: [] })
  })
})

describe('splitTodoTitle', () => {
  it('reads a short lead before a colon as the group', () => {
    expect(splitTodoTitle('Get oriented: Sign in and fill in your team profile')).toEqual({
      group: 'Get oriented',
      title: 'Sign in and fill in your team profile',
    })
  })
  it('leaves a time, an address and a plain title whole', () => {
    expect(splitTodoTitle('Call at 10: 30 sharp').group).toBeNull()
    expect(splitTodoTitle('Read https: //x').group).toBeNull()
    expect(splitTodoTitle('Book the hall')).toEqual({ group: null, title: 'Book the hall' })
  })
})

describe('groupTodos', () => {
  const t = (title: string) => ({ title })
  it('gathers shared leads under headers in first-seen order and strips the lead', () => {
    const groups = groupTodos([t('Get oriented: Sign in'), t('Teach: Week 1'), t('Get oriented: Read governance'), t('Teach: Week 4'), t('Buy pens')])
    expect(groups.map((g) => [g.name, g.todos.map((x) => x.title)])).toEqual([
      ['Get oriented', ['Sign in', 'Read governance']],
      ['Teach', ['Week 1', 'Week 4']],
      [null, ['Buy pens']],
    ])
  })
  it('makes no header from a lead only one to-do carries', () => {
    const groups = groupTodos([t('Note: call the venue'), t('Book the hall')])
    expect(groups).toHaveLength(1)
    expect(groups[0].name).toBeNull()
    expect(groups[0].todos.map((x) => x.title)).toEqual(['Note: call the venue', 'Book the hall'])
  })
  it('counts a lead across the whole list, so a done half still heads the open half', () => {
    const all = [t('Teach: Week 1'), t('Teach: Week 2')]
    expect(groupTodos([all[0]], all)[0].name).toBe('Teach')
  })
})
