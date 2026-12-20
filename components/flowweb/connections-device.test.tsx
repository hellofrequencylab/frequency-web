// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { FlowConnections } from './connections'
import { FlowWebApp } from './app'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
const app = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/lib/flowweb/app-actions', () => ({ manageOwnerFlow: app.run }))
const pulse = {
  id: 'local-pulse', title: 'Local pulse',
  lines: ['Public events starting in the next 14 days: 4.', 'Check the public calendar before sharing a roundup.', 'Do not share this'],
}
const network = vi.fn()
const model = { availability: vi.fn(), create: vi.fn() }
const session = { prompt: vi.fn(), destroy: vi.fn() }
let host: HTMLDivElement
let root: Root
const render = (space = 'private-space') =>
  act(() => root.render(<FlowConnections spaceId={space} source={pulse} />))
async function click(label: string) {
  const button = [...host.querySelectorAll('button')].find(el => el.textContent === label)
  expect(button).toBeTruthy()
  await act(async () => button!.click())
}
async function review() {
  render()
  await click('Review on-device request')
}
const generate = () => click('Draft on this device')
const answer = 'Look at the calendar and find something to try.'

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('fetch', network)
  vi.stubGlobal('isSecureContext', true)
  vi.stubGlobal('LanguageModel', model)
  model.availability.mockResolvedValue('available')
  model.create.mockResolvedValue(session)
  session.prompt.mockResolvedValue(answer)
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})
afterEach(() => {
  act(() => root.unmount())
  host.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
  expect(network).not.toHaveBeenCalled()
})

it('uses the exact reviewed request for a single local draft and releases the model', async () => {
  await review()
  expect(model.availability).not.toHaveBeenCalled()
  expect(host.querySelector('a')).toBeNull()
  const requestText = host.textContent
  await generate()
  expect(model.create).toHaveBeenCalledTimes(1)
  expect(session.prompt).toHaveBeenCalledTimes(1)
  const [prompt, options] = session.prompt.mock.calls[0]
  expect(requestText).toContain(prompt)
  expect(prompt).toContain('4 public events starting in the next 14 days')
  expect(prompt).not.toMatch(/Do not share|private-space/)
  expect(model.create.mock.calls[0][0]).toEqual({ ...model.availability.mock.calls[0][0], signal: options.signal })
  expect(host.textContent).toContain('Drafted on this device')
  expect(host.querySelector('textarea')?.value).toBe('There are 4 public events starting in the next 14 days.\n\n' + answer)
  expect(session.destroy).toHaveBeenCalledTimes(1)
  await click('Discard')
  expect(host.textContent).not.toContain(answer)
})
it.each(['downloadable', 'downloading', 'unavailable', 'unknown'])('skips creation for %s', async status => {
  model.availability.mockResolvedValue(status)
  await review()
  await generate()
  expect(model.create).not.toHaveBeenCalled()
  expect(host.textContent).toContain('ready on-device model')
  expect(host.querySelector('a')).toBeNull()
})
it('fails closed when the browser lacks the API', async () => {
  vi.stubGlobal('LanguageModel', undefined)
  await review()
  await generate()
  expect(host.textContent).toContain('ready on-device model')
  expect(model.create).not.toHaveBeenCalled()
})
it('refuses insecure contexts', async () => {
  vi.stubGlobal('isSecureContext', false)
  await review()
  await generate()
  expect(model.availability).not.toHaveBeenCalled()
})
it.each(['stopped', 'discarded', 'space change', 'timeout'])('ignores a late response after %s', async reason => {
  let complete!: (reply: string) => void
  vi.useFakeTimers()
  session.prompt.mockReturnValueOnce(new Promise<string>(resolve => { complete = resolve }))
  await review()
  await generate()
  if (reason === 'stopped') await click('Stop drafting')
  if (reason === 'discarded') await click('Discard')
  if (reason === 'space change') render('another-space')
  if (reason === 'timeout') act(() => { vi.advanceTimersByTime(30_000) })
  expect(session.prompt.mock.calls[0][1].signal.aborted).toBe(true)
  expect(session.destroy).toHaveBeenCalledTimes(1)
  await act(async () => complete(answer))
  expect(host.textContent).not.toContain(answer)
  expect(host.textContent).not.toContain('Stop drafting')
})
it('releases a session created after cancellation without prompting it', async () => {
  let complete!: (model: typeof session) => void
  model.create.mockReturnValueOnce(new Promise<typeof session>(resolve => { complete = resolve }))
  await review()
  await generate()
  await click('Stop drafting')
  await act(async () => complete(session))
  expect(session.prompt).not.toHaveBeenCalled()
  expect(session.destroy).toHaveBeenCalledTimes(1)
})
it('displays neither raw errors nor unverified output, then permits a fresh attempt', async () => {
  session.prompt.mockRejectedValueOnce(new Error('internal error')).mockResolvedValueOnce('<a>calendar</a>')
  await review()
  await generate()
  expect(host.textContent).not.toContain('internal error')
  await generate()
  expect(host.textContent).toContain('did not pass')
  expect(host.textContent).not.toContain('<a>')
  await generate()
  expect(host.textContent).toContain(answer)
  expect(session.destroy).toHaveBeenCalledTimes(3)
})
it('aborts when switching from the owner AI tab and does not write back to the host', async () => {
  session.prompt.mockReturnValueOnce(new Promise(() => {}))
  app.run.mockResolvedValue({ ok: true, preview: pulse })
  act(() => root.render(<FlowWebApp spaceId="a" />))
  const select = host.querySelector('select')!
  act(() => {
    select.value = pulse.id
    select.dispatchEvent(new Event('change', { bubbles: true }))
  })
  await click('Preview flow')
  await click('Use my AI')
  await click('Review on-device request')
  await generate()
  await click('Flows')
  expect(session.destroy).toHaveBeenCalledTimes(1)
  await click('AI connections')
  expect(host.textContent).not.toContain('Stop drafting')
  expect(app.run).toHaveBeenCalledTimes(1)
})

it('requires independent clicks for model setup and drafting, with no Space input during setup', async () => {
  model.availability.mockResolvedValueOnce('downloadable')
  const setup = { prompt: vi.fn(), destroy: vi.fn() }
  model.create.mockResolvedValueOnce(setup)
  await review()
  await generate()
  expect(host.textContent).toContain('large model')
  expect(model.create).not.toHaveBeenCalled()
  await click('Set up browser model')
  expect(setup.prompt).not.toHaveBeenCalled()
  expect(setup.destroy).toHaveBeenCalledTimes(1)
  expect(Object.keys(model.create.mock.calls[0][0]).sort()).toEqual(['expectedInputs', 'expectedOutputs', 'monitor', 'signal'])
  expect(session.prompt).not.toHaveBeenCalled()
  expect(host.textContent).toContain('Model ready')
  await generate()
  expect(session.prompt).toHaveBeenCalledTimes(1)
  expect(host.textContent).toContain(answer)
})
it('cancels a delayed setup without ever triggering a draft', async () => {
  let complete!: (value: typeof session) => void
  model.availability.mockResolvedValueOnce('downloading')
  model.create.mockReturnValueOnce(new Promise<typeof session>(resolve => { complete = resolve }))
  await review()
  await generate()
  await click('Set up browser model')
  const options = model.create.mock.calls[0][0]
  act(() => options.monitor({ addEventListener: (_: string, callback: (item: { loaded: number }) => void) => callback({ loaded: 0.32 }) }))
  expect(host.textContent).toContain('32% complete')
  await click('Stop waiting')
  expect(options.signal.aborted).toBe(true)
  await act(async () => complete(session))
  expect(session.destroy).toHaveBeenCalledTimes(1)
  expect(session.prompt).not.toHaveBeenCalled()
  expect(host.textContent).not.toContain('Model ready')
})
