// @vitest-environment jsdom
import { act, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'

const save = vi.hoisted(() => vi.fn())
vi.mock('@/app/(main)/pages/canvas/document-actions', () => ({ saveCanvasNodeDraft: save }))

import type { CanvasDocumentView } from '@/lib/builder/canvas-document'
import { acrossSlot, type LayerTree } from '@/lib/builder/canvas-tree'
import { useCanvasDocument } from './use-canvas-document'
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

// PROG-E6K. The two things the Layers keys ask of the page go through the canvas's one draft write, with the
// revision it was read at: a move across columns (an ordinary move to a slot) and the removal of a named block
// (the same kept removal the Remove button sends, so Undo puts it back). The server is a stub.

const A = 'ntext0000001'
const B = 'ntext0000002'
const FIELD = [{ key: 'text', label: 'Text', kind: 'textarea' as const }]
const node = (nid: string) => ({ nid, title: 'Text', fields: FIELD, elsewhere: 0, node: { nid, type: 'text', content: { text: nid } } })
const shape = (left: string[], right: string[]) => {
  const tree: LayerTree = [{ id: 'r1', label: 'Row 1', split: 'even', columns: [left.map((id) => ({ id, label: 'Text' })), right.map((id) => ({ id, label: 'Text' }))] }]
  return { tree, layers: [...left, ...right].map((id) => ({ id, label: 'Text' })), nodes: [...left, ...right].map(node), inserter: { presets: [], blanks: [] } }
}
const view = (canSave = true): CanvasDocumentView => ({ spaceId: 'space-1', spaceName: 'Calm', source: 'draft', canSave, notice: null, base: { revision: 2, fingerprint: 'f2' }, ...shape([A, B], []) })
let revision = 2
const answer = (left: string[], right: string[], selected: string) => {
  revision += 1
  return { ok: true, base: { revision, fingerprint: `f${revision}` }, node: { nid: selected, type: 'text' }, view: shape(left, right) }
}

type Api = ReturnType<typeof useCanvasDocument>
let api: Api
function Harness({ document }: { document: CanvasDocumentView }) {
  const value = useCanvasDocument(document)
  useEffect(() => { api = value })
  return null
}
let root: ReturnType<typeof createRoot>
const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(1000) })
const mount = (document: CanvasDocumentView) => act(async () => root.render(<Harness document={document} />))

beforeEach(() => {
  vi.useFakeTimers()
  save.mockReset()
  revision = 2
  root = createRoot(globalThis.document.createElement('div'))
})
afterEach(async () => { await act(async () => root.unmount()); vi.useRealTimers() })

it('saves a move across columns as one move at the revision the page was read at, and Undo sends it back', async () => {
  await mount(view())
  save.mockResolvedValueOnce(answer([A], [B], B)).mockResolvedValueOnce(answer([A, B], [], B))
  const to = acrossSlot(api.tree!, B, 1)!
  expect(to).toEqual({ rowId: 'r1', col: 1, index: 0 })
  await act(async () => api.move(B, to))
  // Shown at once, before the server answers.
  expect(api.tree![0]!.columns.map((stack) => stack.map((layer) => layer.id))).toEqual([[A], [B]])
  await settle()
  expect(save).toHaveBeenCalledTimes(1)
  expect(save.mock.calls[0]![0]).toMatchObject({ spaceId: 'space-1', nid: B, base: { revision: 2, fingerprint: 'f2' }, change: { kind: 'move', to } })
  expect(api.undoLabel).toBe('Undo move')
  await act(async () => api.undo())
  await settle()
  expect(save.mock.calls[1]![0]).toMatchObject({ nid: B, base: { revision: 3, fingerprint: 'f3' }, change: { kind: 'move', to: { rowId: 'r1', col: 0, index: 1 } } })
})

it('removes a named block that is not the selected one through the same write, kept so Undo can put it back', async () => {
  await mount(view())
  save.mockResolvedValueOnce(answer([A], [], A))
  expect(api.selectedId).toBe(A)
  await act(async () => api.removeBlock(B))
  await settle()
  expect(save.mock.calls.map(([input]) => [input.nid, input.change, input.base])).toEqual([[B, { kind: 'remove', keep: true }, { revision: 2, fingerprint: 'f2' }]])
  expect(api.tree![0]!.columns[0]!.map((layer) => layer.id)).toEqual([A])
  expect(api.undoLabel).toBe('Undo remove')
})

it('sends nothing for a block that is not on the page, or on a page that cannot be saved', async () => {
  await mount(view())
  await act(async () => api.removeBlock('nnotthere001'))
  await settle()
  expect(save).not.toHaveBeenCalled()
  await act(async () => root.unmount())
  root = createRoot(globalThis.document.createElement('div'))
  await mount(view(false))
  await act(async () => api.removeBlock(B))
  await settle()
  expect(save).not.toHaveBeenCalled()
})
