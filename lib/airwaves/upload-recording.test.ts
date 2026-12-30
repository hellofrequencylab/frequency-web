import { beforeEach, expect, it, vi } from 'vitest'
import { uploadRecordingFile } from './upload-recording'

const mocks = vi.hoisted(() => ({ start: vi.fn(), upload: vi.fn(), finish: vi.fn() }))
vi.mock('@/lib/page-editor/loom-field-actions', () => ({
  startRecordingUpload: mocks.start, finishRecordingUpload: mocks.finish,
}))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({ storage: { from: (bucket: string) => {
    expect(bucket).toBe('studio-media')
    return { uploadToSignedUrl: mocks.upload }
  } } }),
}))
beforeEach(() => {
  vi.clearAllMocks()
  mocks.start.mockResolvedValue({ ok: true, value: { bucket: 'studio-media', path: 'studio/m', token: 'ticket' } })
  mocks.upload.mockResolvedValue({ error: null })
  mocks.finish.mockResolvedValue({ ok: true, value: { title: 'River' } })
})
it.each([['a.mp3', 'audio/mpeg'], ['b.mp4', 'video/mp4']])('files %s with its title only after signed upload', async (name, type) => {
  const file = new File(['sample'], name, { type })
  expect(await uploadRecordingFile('studio', file, 'River')).toEqual({ ok: true, value: { title: 'River' } })
  expect(mocks.start).toHaveBeenCalledWith('studio', { name, type, size: file.size })
  expect(mocks.upload).toHaveBeenCalledWith('studio/m', 'ticket', file, { contentType: type, upsert: false })
  expect(mocks.finish).toHaveBeenCalledWith('studio', { path: 'studio/m', name, type, title: 'River' })
})
it('does not file a recording after a failed transfer', async () => {
  mocks.upload.mockResolvedValueOnce({ error: 'offline' })
  expect((await uploadRecordingFile('studio', new File([], 'a.mp3'))).ok).toBe(false)
  expect(mocks.finish).not.toHaveBeenCalled()
})
