// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { expect, it, vi } from 'vitest'

const rollback = vi.hoisted(() => vi.fn())
vi.mock('@/lib/crm/import/actions', () => ({
  extractContactsAction: async () => ({ data: { contacts: [{ displayName: 'Lee', email: 'lee@x.test' }] } }),
  stageImport: async () => ({ data: { id: 'imp', mapping: [], remembered: false } }),
  saveMapping: async () => ({ data: undefined }), suggestMapping: vi.fn(),
  previewImport: async () => ({ data: { diff: { created: 3, merged: 0, skipped: 0, failed: 0 }, errors: [], customKeys: [] } }),
  commitAction: async () => ({ data: { created: 3, merged: 0, skipped: 0, failed: 0, total: 3 } }),
  extractZipSources: vi.fn(), extractSpreadsheetSource: vi.fn(), listKnownCustomFields: async () => [], rollbackAction: rollback,
}))
import { ImportWizard } from './import-wizard'

it('names who an undo could not remove and why, then finishes on the next undo', async () => {
  ;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true
  rollback.mockResolvedValueOnce({ data: { deleted: 2, kept: [{ id: 'c1', name: 'Lee Park', reason: 'They have messages in your Inbox.' }] } })
    .mockResolvedValueOnce({ data: { deleted: 1, kept: [] } })
  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  const press = (words: string) => act(async () => { [...host.querySelectorAll('button')].find(b => b.textContent?.includes(words))!.click() })
  await act(async () => root.render(<ImportWizard targetKind="space" spaces={[]} lockedSpace={{ id: 's', name: 'Studio' }} />))
  await press('Or paste a list')
  await act(async () => {
    const box = host.querySelector('textarea')!
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, 'Lee lee@x.test')
    box.dispatchEvent(new Event('input', { bubbles: true }))
  })
  await press('Pull out the contacts')
  await press('Review before import')
  await press('Import 3 contacts')
  await press('Undo this import')
  expect(host.textContent).toContain('We removed 2 contacts this import added. 1 could not be removed.')
  expect(host.textContent).toContain('Import partly undone')
  expect(host.querySelector('[aria-label="Contacts we could not remove"]')?.textContent).toContain('Lee Park. They have messages in your Inbox.')
  await press('Undo this import')
  expect(host.textContent).toContain('Import undone')
  expect(host.querySelector('[aria-label="Contacts we could not remove"]')).toBeNull()
  act(() => root.unmount())
})
