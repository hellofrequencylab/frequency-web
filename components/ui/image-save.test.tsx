// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { ImageUpload } from './image-upload'
import { MultiImageUpload } from './multi-image-upload'

const mocks = vi.hoisted(() => ({ upload: vi.fn(), user: vi.fn(), prepare: vi.fn() }))
vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: mocks.user },
    storage: { from: () => ({
      upload: mocks.upload,
      getPublicUrl: (path: string) => ({ data: { publicUrl: 'https://example.org/' + path } }),
    }) },
  }),
}))
vi.mock('@/lib/library/image-shrink', () => ({ prepareImageForUpload: mocks.prepare, SERVER_MAX_BYTES: 4_000_000 }))
vi.mock('@/components/loom/loom-picker', () => ({ LoomPicker: () => null }))
vi.mock('@/components/ui/dialog', () => ({ Dialog: ({ children }: { children: ReactNode }) => <section>{children}</section> }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/components/image-edit/image-editor', () => ({
  default: ({ onApply, error }: { onApply: (result: { file: File }) => Promise<void>; error: string }) =>
    <div data-editor>{error}<button onClick={() => onApply({ file: new File(['edited'], 'edit.png', { type: 'image/png' }) })}>Apply</button></div>,
}))

let root: Root
const original = ['a.jpg', 'b.jpg']
const changed = vi.fn()
const denied = 'new row violates row-level security policy for table "objects"'
const editor = () => document.querySelector('[data-editor]')
async function click(selector: string, index = 0) {
  await act(async () => { document.querySelectorAll<HTMLButtonElement>(selector)[index].click() })
}
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.resetAllMocks()
  mocks.prepare.mockImplementation(async (file: File) => ({ file }))
  mocks.user.mockResolvedValue({ data: { user: { id: 'owner' } } })
  mocks.upload.mockResolvedValue({ error: null })
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(async () => {
  await act(async () => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it.each(['gallery', 'path', 'url'])('inserts a new %s copy and keeps the same edit available after a denial', async kind => {
  mocks.upload.mockResolvedValueOnce({ error: { message: denied } })
  await act(async () => root.render(kind === 'gallery'
    ? <MultiImageUpload loom folder="commerce-gallery" value={original} max={2} onChange={changed} />
    : <ImageUpload mode={kind === 'url' ? 'url' : 'path'} value="https://example.org/b.jpg" onChange={changed} />))
  await click('[data-image-edit-button]', kind === 'gallery' ? 1 : 0)
  const first = editor()
  expect(first).toBeTruthy()
  await click('[data-editor] button')
  expect(changed).not.toHaveBeenCalled()
  expect(editor()).toBe(first)
  expect(editor()?.textContent).toMatch(/try again/i)
  expect(document.body.textContent).not.toContain(denied)
  await click('[data-editor] button')
  expect(editor()).toBeNull()
  expect(changed).toHaveBeenCalledTimes(1)
  const [path, file, options] = mocks.upload.mock.calls[1]
  expect(path).toMatch(kind === 'gallery' ? /^owner\/commerce-gallery\/.+\.png$/ : /^owner\/covers\/.+\.png$/)
  expect(path).not.toEqual(mocks.upload.mock.calls[0][0])
  expect(options).toEqual({ contentType: 'image/png', upsert: false })
  expect(file.name).toBe('edit.png')
  expect(changed.mock.calls[0][0]).toEqual(kind === 'gallery' ? [original[0], path] :
    kind === 'url' ? expect.stringContaining('https://example.org/' + path) : path)
})

it('retains a crop if the server refuses a gallery upload, then replaces only its original slot', async () => {
  const upload = vi.fn().mockResolvedValueOnce({ error: 'Please retry.' }).mockResolvedValue({ path: 'edited.jpg' })
  await act(async () => root.render(<MultiImageUpload value={original} onChange={changed} upload={upload} />))
  await click('[data-image-edit-button]')
  await click('[data-editor] button')
  expect(editor()?.textContent).toContain('Please retry.')
  expect(changed).not.toHaveBeenCalled()
  await click('[data-editor] button')
  expect(changed).toHaveBeenCalledWith(['edited.jpg', 'b.jpg'])
  expect(mocks.upload).not.toHaveBeenCalled()
})

it('keeps a single edit open through conversion and sign-in failures', async () => {
  mocks.prepare.mockResolvedValueOnce({ error: 'Conversion failed.' })
  mocks.user.mockResolvedValue({ data: { user: null } })
  await act(async () => root.render(<ImageUpload value="https://example.org/a.png" onChange={changed} />))
  await click('[data-image-edit-button]')
  await click('[data-editor] button')
  expect(editor()?.textContent).toContain('Conversion failed.')
  await click('[data-editor] button')
  expect(editor()?.textContent).toMatch(/sign in/i)
  expect(mocks.upload).not.toHaveBeenCalled()
  expect(changed).not.toHaveBeenCalled()
})
