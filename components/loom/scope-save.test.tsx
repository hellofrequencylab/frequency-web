// @vitest-environment jsdom
import { act, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { LoomPicker } from './loom-picker'
import { ImageUpload } from '@/components/ui/image-upload'
import { MultiImageUpload } from '@/components/ui/multi-image-upload'
import { InlineCover } from '@/components/admin/inline/inline-cover'
import { LoomImageField } from '@/components/entity-blocks/controls/loom-image-field'

const { upload, images } = vi.hoisted(() => ({ upload: vi.fn(), images: vi.fn() }))
const copy = { id: 'copy', url: 'https://images.example/crop.jpg' }
const original = { id: 'master', url: 'https://images.example/original.jpg', title: 'Original', kind: 'image', alt: 'Description' }

vi.mock('@/lib/loom/picker-actions', () => ({
  loomScope: async (key: string) => ({ scope: { key }, config: { tabs: { images: true, elements: true } } }),
  loomScopes: async () => ({ scopes: [{ key: 'space', label: 'Other Space', kind: 'space' }], config: { tabs: { images: true, spaces: true } } }),
  loomImages: images,
  uploadLoomImage: upload,
}))
vi.mock('@/lib/library/image-shrink', () => ({ prepareImageForUpload: async (file: File) => ({ file }), SERVER_MAX_BYTES: 4_000_000 }))
vi.mock('@/lib/library/image-describe', () => ({ describeImage: async () => null, appendImageDescriptor: () => {} }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('@/components/ui/dialog', () => ({ Dialog: ({ children }: { children: ReactNode }) => <div>{children}</div> }))
vi.mock('@/lib/admin/use-edit-mode', () => ({ useEditMode: () => ({ editing: true }) }))
vi.mock('next/image', () => ({ default: ({ src }: { src: string }) => <span data-photo={src} /> }))
vi.mock('@/components/image-edit/image-editor', () => ({
  default: ({ onApply, error }: { onApply: (p: { file: File }) => void; error?: string }) =>
    <button data-apply onClick={() => onApply({ file: new File(['test'], 'edit.jpg', { type: 'image/jpeg' }) })}>{error ?? 'Apply'}</button>,
}))

let root: Root
const button = (key: string) => document.querySelector<HTMLButtonElement>(key)!
const click = async (key: string) => act(async () => button(key).click())
const render = async (view: ReactNode) => act(async () => root.render(view))
beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  upload.mockReset().mockResolvedValue(copy)
  images.mockReset().mockResolvedValue({ assets: [original], tags: [] })
  root = createRoot(document.body.appendChild(document.createElement('div')))
})
afterEach(() => {
  act(() => root.unmount())
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

it('retains the selected reference across filtering, drops it when the owning Space changes', async () => {
  const use = vi.fn()
  const view = (key: string) => <LoomPicker open multiple scopeKey={key} onClose={vi.fn()} onSelectManyAssets={use} />
  await render(view('first'))
  await click('[title="Original"]')
  await render(view('second'))
  expect(document.body.textContent).toContain('0 selected')
  await click('[title="Original"]')
  images.mockResolvedValue({ assets: [], tags: [] })
  await act(async () => [...document.querySelectorAll('button')].find(b => b.textContent?.trim() === 'Elements')!.click())
  expect(button('[title="Original"]')).toBeNull()
  await act(async () => [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Add 1'))!.click())
  expect(use).toHaveBeenCalledWith([{ assetId: original.id, url: original.url, alt: original.alt }])
})

it('replaces a selected original exactly once and confirms the crop with its own id', async () => {
  const use = vi.fn()
  await render(<LoomPicker open multiple scopeKey="space" onClose={vi.fn()} onSelectManyAssets={use} />)
  await click('[title="Original"]')
  await click('[data-loom-edit-tile]')
  await click('[data-apply]')
  await act(async () => [...document.querySelectorAll('button')].find(b => b.textContent?.includes('Add 1'))!.click())
  expect(use).toHaveBeenCalledWith([{ url: copy.url, assetId: copy.id, alt: null }])
})

it('ignores a late crop result when switched to another Space', async () => {
  let finish!: (v: typeof copy) => void
  upload.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const use = vi.fn()
  const view = (key: string) => <LoomPicker open scopeKey={key} onClose={vi.fn()} onSelectAsset={use} />
  await render(view('first'))
  await click('[data-loom-edit-tile]')
  await click('[data-apply]')
  await render(view('second'))
  await act(async () => finish(copy))
  expect(upload).toHaveBeenCalledWith('first', expect.any(FormData))
  expect(use).not.toHaveBeenCalled()
})

it.each(['single', 'adapter', 'block', 'cover'])('drops a late %s crop even after returning to the original Space', async kind => {
  let finish!: (v: typeof copy) => void
  upload.mockReturnValueOnce(new Promise(resolve => { finish = resolve }))
  const change = vi.fn()
  const persist = vi.fn().mockResolvedValue(undefined)
  const view = (scopeKey: string) => {
    const value = scopeKey === 'first' ? original.url : 'https://images.example/second.jpg'
    if (kind === 'cover') return <InlineCover forceEdit canEdit scopeKey={scopeKey} value={value} alt="Cover" onChange={change} setUrl={persist} />
    if (kind === 'block') return <LoomImageField label="Photo" scopeKey={scopeKey} value={value} onChange={change} />
    return <ImageUpload scopeKey={scopeKey} value={value} onChange={change} onChangeAsset={change}
      uploadFn={kind === 'adapter' ? file => upload(scopeKey, file) : undefined} />
  }
  await render(view('first'))
  await click('[data-image-edit-button]')
  await click('[data-apply]')
  expect(upload).toHaveBeenCalledWith('first', expect.anything())
  await render(view('second'))
  expect(button('[data-apply]')).toBeNull()
  await render(view('first'))
  await act(async () => finish(copy))
  expect(persist).not.toHaveBeenCalled()
  expect(change).not.toHaveBeenCalled()
  await click('[data-image-edit-button]')
  await click('[data-apply]')
  expect(change).toHaveBeenCalled()
})

it('keeps the new cover when a previous Space finishes writing its cover', async () => {
  let finish!: () => void
  const persist = vi.fn().mockReturnValueOnce(new Promise<void>(resolve => { finish = resolve }))
  const change = vi.fn()
  const view = (scopeKey: string, value: string) =>
    <InlineCover forceEdit canEdit scopeKey={scopeKey} value={value} alt="Cover" onChange={change} setUrl={persist} />
  await render(view('first', original.url))
  await click('[data-image-edit-button]')
  await click('[data-apply]')
  expect(persist).toHaveBeenCalledWith(copy.url)
  const second = 'https://images.example/second.jpg'
  await render(view('second', second))
  await act(async () => finish())
  expect(change).not.toHaveBeenCalled()
  expect(document.querySelector('[data-photo]')?.getAttribute('data-photo')).toBe(second)
})

it.each(['gallery', 'single', 'adapter'])('saves a %s crop through the owner and reloads its exact URL', async kind => {
  const save = vi.fn()
  const reference = vi.fn()
  const view = (url: string) => kind === 'gallery'
    ? <MultiImageUpload loom loomScopeKey="space" value={[url]} onChange={save} />
    : <ImageUpload value={url} scopeKey="space" onChange={save} onChangeAsset={reference}
        uploadFn={kind === 'adapter' ? file => upload('space', file) : undefined} />
  await render(view(original.url))
  await click('[data-image-edit-button]')
  await click('[data-apply]')
  expect(upload).toHaveBeenCalledWith('space', expect.anything())
  expect(save).toHaveBeenCalledWith(kind === 'gallery' ? [copy.url] : copy.url)
  if (kind !== 'gallery') expect(reference).toHaveBeenCalledWith({ url: copy.url, assetId: copy.id })
  await render(null)
  const value = JSON.parse(JSON.stringify(save.mock.calls[0][0]))
  await render(view(kind === 'gallery' ? value[0] : value))
  expect(document.querySelector('[data-photo]')?.getAttribute('data-photo')).toBe(copy.url)
})

it('keeps a cover edit open when the entity write fails after a successful image upload', async () => {
  const save = vi.fn().mockResolvedValueOnce({ error: 'Save failed' }).mockResolvedValue(undefined)
  const changed = vi.fn()
  await render(<InlineCover forceEdit canEdit scopeKey="space" value={original.url} alt="Cover" onChange={changed} setUrl={save} />)
  await click('[data-image-edit-button]')
  await click('[data-apply]')
  expect(button('[data-apply]').textContent).toBe('Save failed')
  expect(changed).not.toHaveBeenCalled()
  await click('[data-apply]')
  expect(changed).toHaveBeenCalledWith(copy.url)
  expect(upload).toHaveBeenCalledWith('space', expect.any(FormData))
})

it('files a drop in the specified Space and never falls back to a personal write on refusal', async () => {
  const changed = vi.fn()
  const reference = vi.fn()
  upload.mockResolvedValueOnce({ error: 'Library full' })
  await render(<ImageUpload value={null} scopeKey="space" onChange={changed} onChangeAsset={reference} />)
  const drop = async () => act(async () => {
    const event = new Event('drop', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'dataTransfer', { value: { files: [new File(['photo'], 'sample.jpg', { type: 'image/jpeg' })] } })
    button('[data-image-drop-zone]').dispatchEvent(event)
  })
  await drop()
  expect(changed).not.toHaveBeenCalled()
  expect(document.body.textContent).toContain('Library full')
  await drop()
  expect(upload.mock.calls.map(([scope]) => scope)).toEqual(['space', 'space'])
  expect(changed).toHaveBeenCalledWith(copy.url)
  expect(reference).toHaveBeenCalledWith({ url: copy.url, assetId: copy.id })
})
