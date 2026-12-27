// @vitest-environment jsdom
// Drag and drop on the email "Choose a photo" popup (LIVE-4192). A file drag over the card shows the drop
// overlay; a drop runs the same upload path as the Upload button, one file after another; a drag that
// carries no files (a grid photo, a text selection) is ignored.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'

;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

const uploads = vi.hoisted(() => ({ names: [] as string[] }))
vi.mock('@/lib/email-studio/loom-actions', () => ({
  listEmailLoomImages: async () => [],
  uploadEmailLoomImage: async (fd: FormData) => {
    const f = fd.get('file') as File
    uploads.names.push(f.name)
    return { id: `id-${f.name}`, url: `https://cdn.test/${f.name}` }
  },
}))
vi.mock('@/lib/library/image-shrink', () => ({
  isHeicFile: (f: File) => /\.hei[cf]$/i.test(f.name),
  prepareImageForUpload: async (file: File) => ({ file }),
}))
vi.mock('@/components/image-edit/image-editor', () => ({ ImageEditor: () => null }))

import { LoomImagePopup } from './loom-image-popup'

let container: HTMLDivElement
let root: Root
beforeEach(async () => {
  uploads.names.length = 0
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () =>
    root.render(<LoomImagePopup open currentUrl="" currentAlt="" onClose={() => {}} onSelect={() => {}} />),
  )
})
afterEach(() => {
  act(() => root.unmount())
  container.remove()
})

function card(): HTMLElement {
  const heading = Array.from(document.querySelectorAll('h2')).find((h) => h.textContent === 'Choose a photo')!
  return heading.closest('.lift-3') as HTMLElement
}
function drag(type: string, target: HTMLElement, opts: { types: string[]; files?: File[] }) {
  const ev = new Event(type, { bubbles: true, cancelable: true })
  Object.defineProperty(ev, 'dataTransfer', {
    value: { types: opts.types, files: opts.files ?? [], dropEffect: 'none' },
  })
  target.dispatchEvent(ev)
  return ev
}
const img = (name: string) => new File(['x'], name, { type: 'image/jpeg' })

describe('email photo popup drag and drop', () => {
  it('shows the drop overlay on a file drag and hides it on leave', async () => {
    const el = card()
    await act(async () => { drag('dragenter', el, { types: ['Files'] }) })
    expect(document.body.textContent).toContain('Drop photos to upload')
    await act(async () => { drag('dragleave', el, { types: ['Files'] }) })
    expect(document.body.textContent).not.toContain('Drop photos to upload')
  })

  it('uploads every dropped image in order and skips non-images with a message', async () => {
    const el = card()
    await act(async () => { drag('dragenter', el, { types: ['Files'] }) })
    let ev!: Event
    await act(async () => {
      ev = drag('drop', el, {
        types: ['Files'],
        files: [img('a.jpg'), new File(['x'], 'notes.txt', { type: 'text/plain' }), img('b.jpg')],
      })
    })
    expect(ev.defaultPrevented).toBe(true)
    expect(uploads.names).toEqual(['a.jpg', 'b.jpg'])
    expect(document.body.textContent).toContain('notes.txt is not an image.')
    expect(document.body.textContent).not.toContain('Drop photos to upload')
    expect(document.querySelectorAll('img[src="https://cdn.test/b.jpg"]').length).toBeGreaterThan(0)
  })

  it('ignores a drag that carries no files', async () => {
    const el = card()
    await act(async () => { drag('dragenter', el, { types: ['text/plain'] }) })
    expect(document.body.textContent).not.toContain('Drop photos to upload')
    await act(async () => { drag('drop', el, { types: ['text/plain'] }) })
    expect(uploads.names).toEqual([])
  })
})
