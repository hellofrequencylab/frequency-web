// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AnswerForm } from './answer-form'

let root: Root
let box: HTMLDivElement
const action = vi.fn()
const field = () => box.querySelector('input')!
async function send(value: string, clearOnSave = false) {
  await act(async () =>
    root.render(
      <AnswerForm action={action} clearOnSave={clearOnSave}>
        <input name="rate" defaultValue="" />
        <button type="submit">Save</button>
      </AnswerForm>,
    ),
  )
  field().value = value
  await act(async () => box.querySelector('button')!.click())
}
beforeEach(() => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  action.mockReset()
  box = document.createElement('div')
  document.body.append(box)
  root = createRoot(box)
})
afterEach(async () => {
  await act(async () => root.unmount())
  box.remove()
})

describe('AnswerForm (LIVE-4840)', () => {
  it('keeps what was typed and says why when the save is refused', async () => {
    action.mockResolvedValue({ error: 'Write each rate as a plain number.' })
    await send('abc', true)
    expect(box.querySelector('[role=alert]')?.textContent).toContain('plain number')
    expect(field().value).toBe('abc')
  })

  it('says Saved, and only an add-another form empties', async () => {
    action.mockResolvedValue({ ok: true })
    await send('5')
    expect(box.querySelector('[role=status]')?.textContent).toBe('Saved.')
    expect(field().value).toBe('5')
    await send('6', true)
    expect(field().value).toBe('')
  })

  it('a dropped connection keeps the form', async () => {
    action.mockRejectedValue(new TypeError('Failed to fetch'))
    await send('5')
    expect(box.querySelector('[role=alert]')?.textContent).toContain('could not reach Frequency')
    expect(field().value).toBe('5')
  })
})
