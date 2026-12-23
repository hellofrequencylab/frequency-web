// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Recording } from '@/lib/airwaves/types'

// The form runs against the real action; the session, the stored recording and the gated save are stand-ins.
const m = vi.hoisted(() => ({ caller: vi.fn(), update: vi.fn(), get: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth', () => ({ getCallerProfile: m.caller }))
vi.mock('@/lib/spaces/store', () => ({ getVisibleSpaceBySlug: vi.fn() }))
vi.mock('@/lib/spaces/entitlements', () => ({ getSpaceCapabilities: vi.fn() }))
vi.mock('@/lib/airwaves/recordings', () => ({ getRecordingById: m.get, updateRecording: m.update, deleteRecording: vi.fn() }))
vi.mock('@/lib/airwaves/shows', () => ({ createShow: vi.fn(), updateShow: vi.fn(), deleteShow: vi.fn() }))
vi.mock('@/lib/library/store', () => ({ searchSpaceLibraryImages: vi.fn() }))
import { saveRecordingDetailsAction } from './actions'
import { RecordingDetailsForm } from './recording-details-form'
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true })

const recording = { id: 'rec', title: 'Drift', description: 'Notes', transcript: null, chapters: [{ startMs: 0, title: 'Opening' }], durationSeconds: 600 } as Recording
beforeEach(() => {
  vi.clearAllMocks()
  m.caller.mockResolvedValue({ id: 'editor' })
  m.get.mockResolvedValue(recording)
  m.update.mockImplementation(async (_who, _id, fields) => ({ ok: true, value: { ...recording, ...fields } }))
})

async function open(onSaved = vi.fn()) {
  const host = document.createElement('div')
  document.body.append(host)
  await act(async () => createRoot(host).render(<RecordingDetailsForm slug="studio" recording={recording} onSaved={onSaved} onClose={vi.fn()} />))
  const type = (index: number, value: string) => act(async () => {
    const box = host.querySelectorAll<HTMLTextAreaElement>('textarea')[index]
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value)
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
  const save = () => act(async () => { host.querySelector('form')!.dispatchEvent(new Event('submit', { bubbles: true, cancelable: true })) })
  return { host, type, save, onSaved }
}

describe('editing a recording', () => {
  it('saves the four fields through the gated update', async () => {
    const ui = await open()
    await ui.type(1, '0:00 Opening\n5:00 Middle')
    await ui.type(2, 'Every word')
    await ui.save()
    expect(m.update).toHaveBeenCalledWith('editor', 'rec', { title: 'Drift', description: 'Notes', transcript: 'Every word', chapters: [{ startMs: 0, title: 'Opening' }, { startMs: 300_000, title: 'Middle' }] })
    expect(ui.onSaved).toHaveBeenCalledTimes(1)
  })
  it('marks the wrong field and sends nothing', async () => {
    const ui = await open()
    await ui.type(1, 'five minutes in')
    await ui.save()
    expect(ui.host.textContent).toContain('Line 1 needs a time and a name')
    expect(ui.host.querySelectorAll('[aria-invalid=true]')).toHaveLength(1)
    expect(m.update).not.toHaveBeenCalled()
  })
  it('keeps the typed text and says so when the save is refused', async () => {
    m.update.mockResolvedValue({ ok: false, error: 'You do not have access to edit this recording.' })
    const ui = await open()
    await ui.type(0, 'New notes')
    await ui.save()
    expect(ui.host.querySelector('[role=alert]')?.textContent).toBe('You do not have access to edit this recording.')
    expect(ui.host.querySelectorAll('textarea')[0].value).toBe('New notes')
    expect(ui.onSaved).not.toHaveBeenCalled()
  })
})

it('checks again on the server: signed out, gone, or a bad field writes nothing', async () => {
  const form = { title: 'Drift', description: '', transcript: '', chapters: '' }
  expect(await saveRecordingDetailsAction('studio', 'rec', { ...form, title: ' ' })).toMatchObject({ ok: false, fields: { title: 'Give the recording a title.' } })
  m.get.mockResolvedValueOnce(null)
  expect(await saveRecordingDetailsAction('studio', 'rec', form)).toMatchObject({ ok: false })
  m.caller.mockResolvedValue(null)
  expect(await saveRecordingDetailsAction('studio', 'rec', form)).toMatchObject({ ok: false, error: 'Sign in to edit a recording.' })
  expect(m.update).not.toHaveBeenCalled()
})
