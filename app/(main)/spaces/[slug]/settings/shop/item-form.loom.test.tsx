// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'
import { ItemForm } from './item-form'
import { uploadLoomImage } from '@/lib/loom/picker-actions'
import { updateProductAction } from './shop-actions'

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }))
vi.mock('./shop-actions', () => ({ updateProductAction: vi.fn() }))
vi.mock('@/lib/loom/picker-actions', () => ({ uploadLoomImage: vi.fn() }))
vi.mock('@/components/airwaves/recording-attach-manager', () => ({ RecordingAttachManager: () => null }))
vi.mock('@/components/studio/writing-questions', () => ({ WritingQuestions: () => null }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('@/lib/supabase/client', () => ({ createClient: () => ({}) }))
vi.mock('@/lib/library/image-shrink', () => ({ prepareImageForUpload: async (file: File) => ({ file }), SERVER_MAX_BYTES: 4000000 }))
vi.mock('@/components/loom/loom-picker', () => ({
  LoomPicker: ({ scopeKey, multiple }: { scopeKey: string; multiple?: boolean }) =>
    multiple ? <span data-library={scopeKey} /> : null,
}))
vi.mock('@/components/image-edit/image-edit-dialog', () => ({
  ImageEditButton: ({ onEdited }: { onEdited: (payload: {file: File}) => Promise<string | undefined> }) =>
    <button type="button" data-crop onClick={() => onEdited({ file: new File(['crop'], 'edit.png', { type: 'image/png' }) })}>Crop</button>,
}))

it.each(['create', 'edit'] as const)('keeps the Space picker closed without an authorized id in %s mode', async mode => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  try {
    await act(async () => root.render(<ItemForm mode={mode} slug="mine" />))
    const choose = Array.from(host.querySelectorAll('button')).find(button => button.textContent?.trim() === 'Choose')
    expect(choose?.disabled).toBe(true)
    expect(uploadLoomImage).not.toHaveBeenCalled()
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})

it.each([
  { slug: 'mine', spaceId: 'space-1' },
  { slug: 'another-store', spaceId: 'space-2' },
])('saves the retried crop to $spaceId regardless of shop slug $slug', async ({ slug, spaceId }) => {
  vi.clearAllMocks()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const images = ['https://example.org/cover.png', 'https://example.org/original.png']
  const url = `https://example.org/${spaceId}/copy.png`
  vi.mocked(uploadLoomImage).mockResolvedValueOnce({error:'Library is full.'}).mockResolvedValueOnce({id:'copy',url})
  vi.mocked(updateProductAction).mockResolvedValue({error:'Test only'})
  try {
    await act(async () => root.render(<ItemForm mode="edit" slug={slug} spaceId={spaceId} status="draft" product={{
      id:'item', title:'Cuff', description:null, priceCents:1000, productKind:'physical',
      condition:'new', service:null, images, category:null, tags:[],
    }} />))
    expect(host.querySelector('[data-library]')?.getAttribute('data-library')).toBe(spaceId)
    const crop = () => host.querySelectorAll<HTMLButtonElement>('[data-crop]')[1].click()
    await act(async () => crop())
    expect(host.textContent).toContain('Library is full.')
    expect(updateProductAction).not.toHaveBeenCalled()
    await act(async () => crop())
    expect(vi.mocked(uploadLoomImage).mock.calls.map(([key]) => key)).toEqual([spaceId, spaceId])
    await act(async () => host.querySelector('form')!.requestSubmit())
    expect(vi.mocked(updateProductAction).mock.calls[0][2].images).toEqual([images[0],url])
  } finally {
    await act(async () => root.unmount())
    host.remove()
    vi.unstubAllGlobals()
  }
})
