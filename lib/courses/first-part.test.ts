import { describe, expect, it } from 'vitest'
import { partPreview, type CoursePart } from './first-part'

const lesson = [
  'Your first meeting is with yourself. Thirty minutes, same time every week. It runs on **PULSE** like everything else:',
  '- Presence, 3 minutes. Phone face down.\n- Unite, 5 minutes. Look back at the week.\n- Lead, 15 minutes. Your [two-week list](/x).',
  'Here’s Maya, a sound healer starting a monthly sound bath in a borrowed yoga room. '.repeat(12).trim(),
  'Staying steady. Overwhelm usually shows up in the body first.',
].join('\n\n')

const part: CoursePart = {
  title: 'Week 1 · The Engine',
  intro: null,
  steps: [
    { id: 'o', title: 'Overview · Slow is smooth', kind: 'reading', minutes: 6, body: 'Welcome to the workshop.\n\nMore.' },
    { id: 'l', title: 'Lesson · The weekly sit-down', kind: 'lesson', minutes: 10, body: lesson },
    { id: 'h', title: 'Homework · Run your first sit-down', kind: 'exercise', minutes: 10, body: 'Do the thing.' },
  ],
}

describe('partPreview', () => {
  it('takes the opening of the first lesson, not the whole week', () => {
    const p = partPreview(part)!
    expect(p.stepId).toBe('l')
    expect(p.blocks).toEqual([
      { kind: 'p', text: 'Your first meeting is with yourself. Thirty minutes, same time every week. It runs on PULSE like everything else:' },
      { kind: 'list', items: ['Presence, 3 minutes. Phone face down.', 'Unite, 5 minutes. Look back at the week.', 'Lead, 15 minutes. Your two-week list.'] },
    ])
    expect(p.cut).toBe(true)
  })

  it('keeps the list a lead-in introduces, even past the budget', () => {
    const p = partPreview(part, 120)!
    expect(p.blocks.map((b) => b.kind)).toEqual(['p', 'list'])
  })

  it('falls back to the first step with a body when there is no lesson', () => {
    const p = partPreview({ ...part, steps: [{ ...part.steps[0] }, { ...part.steps[2], body: '' }] })!
    expect(p.stepId).toBe('o')
    expect(p.blocks).toEqual([{ kind: 'p', text: 'Welcome to the workshop.' }, { kind: 'p', text: 'More.' }])
    expect(p.cut).toBe(false)
  })

  it('returns null when no step has a body', () => {
    expect(partPreview({ ...part, steps: part.steps.map((s) => ({ ...s, body: '' })) })).toBeNull()
  })
})
