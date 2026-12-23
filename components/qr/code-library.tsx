'use client'

import { useState, useSyncExternalStore, useTransition, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { Checkbox } from '@/components/ui/checkbox'
import type { SpaceCode } from '@/lib/qr/space-codes'
import { addSpaceCodeBatch } from '@/lib/qr/code-batch-actions'
import { BATCH_LIMIT, MAX_PASTE, parseCodeRows, readFolders, exportCodeList } from '@/lib/qr/code-batch'

const noop = () => () => {}

function download(name: string, type: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// Use the same inline-logo QR renderer as individual SVG downloads. The sheet
// embeds the SVGs only as images and accepts no markup from the code title.
async function printSheet(codes: SpaceCode[]) {
  const doc = document.implementation.createHTMLDocument('QR codes')
  const style = doc.createElement('style')
  style.textContent = 'body{display:grid;grid-template-columns:1fr 1fr;gap:8mm;font:15px system-ui;text-align:center}figure{break-inside:avoid;margin:0;padding:7mm;border:1px dashed currentColor}img{display:block;width:100%;max-width:54mm;margin:auto}figcaption{max-width:68mm;margin:4mm auto 0;overflow-wrap:anywhere}'
  doc.head.appendChild(style)
  for (const code of codes) {
    const resp = await fetch('/api/qr?format=svg&inline=1&size=600&code=' + encodeURIComponent(code.id))
    if (!resp.ok || !resp.headers.get('content-type')?.includes('image/svg+xml')) throw new Error('QR unavailable')
    const card = doc.createElement('figure')
    const img = doc.createElement('img')
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(await resp.text())
    img.alt = code.title
    const caption = doc.createElement('figcaption')
    caption.textContent = code.title
    card.append(img, caption)
    doc.body.appendChild(card)
  }
  download('frequency-print-sheet.html', 'text/html;charset=utf-8', '<!doctype html>' + doc.documentElement.outerHTML)
}

export function CodeLibrary({ spaceId, viewerId, codes, slots, children }: {
  spaceId: string
  viewerId: string
  codes: SpaceCode[]
  slots: number
  children: (code: SpaceCode) => ReactNode
}) {
  const router = useRouter()
  const key = 'frequency.qr.folders.' + viewerId + '.' + spaceId
  const ready = useSyncExternalStore(noop, () => true, () => false)
  const [saved, setStore] = useState(() => {
    try { return readFolders(window.localStorage.getItem(key)) } catch { return {} }
  })
  const store: Record<string,string> = ready ? saved : {}
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [filter, setFilter] = useState('')
  const [search, setSearch] = useState('')
  const [name, setName] = useState('')
  const [raw, setRaw] = useState('')
  const [batch, setBatch] = useState('')
  const [destination, setDestination] = useState('')
  const [working, start] = useTransition()
  const parsed = parseCodeRows(raw)
  const room = Math.min(BATCH_LIMIT, slots)
  const labels = [...new Set(codes.map(c => store[c.id]).filter(Boolean))].sort()
  const visible = codes.filter(c =>
    (!filter || (filter === 'none' ? !store[c.id] : store[c.id] === filter.slice(1))) &&
    [c.title, c.slug, c.targetUrl].join(' ').toLowerCase().includes(search.trim().toLowerCase()),
  )
  const picked = visible.filter(c => selected.includes(c.id))
  const choice = picked.length ? picked : visible
  const printable = choice.filter(code => code.active)
  const paused = choice.length - printable.length

  function assign(ids: string[], label: string) {
    const next = { ...store }
    for (const id of ids) {
      if (label.trim()) next[id] = label.trim()
      else delete next[id]
    }
    setStore(next)
    try { window.localStorage.setItem(key, JSON.stringify(next)) }
    catch { setError('Your folder changes will last only until this page closes.') }
  }

  function save() {
    if (working || parsed.errors.length || !parsed.rows.length || parsed.rows.length > slots) return
    const id = batch || Array.from(crypto.getRandomValues(new Uint8Array(8)), n => n.toString(16).padStart(2, '0')).join('')
    setBatch(id)
    setMessage('')
    setError('')
    start(async () => {
      try {
        const result = await addSpaceCodeBatch(spaceId, raw, id)
        if ('error' in result) { setError(result.error); return }
        if (destination.trim()) assign(result.data, destination)
        setMessage(result.data.length + (result.data.length === 1 ? ' code saved.' : ' codes saved.') + ' Export or print below.')
        setRaw('')
        setBatch('')
        setSearch('')
        setFilter('')
        setSelected(result.data)
        router.refresh()
      } catch { setError('Could not confirm these codes. Retry with the same list.') }
    })
  }

  return <div className="space-y-4">
    {room > 0 && <details className="rounded-card border border-border bg-surface p-4">
      <summary className="cursor-pointer font-semibold text-text">Add several codes</summary>
      <div className="mt-3 space-y-3 text-body-sm">
        <p className="text-muted">Paste up to {room} rows from a spreadsheet. Put the title first, then a tab or comma and the link.</p>
        <Textarea aria-label="Code titles and links" rows={4} placeholder={'Front desk, /events\nWindow, /circles'} value={raw} disabled={working} maxLength={MAX_PASTE}
          onChange={e => { setRaw(e.target.value); setBatch(''); setError(''); setMessage('') }} />
        <Input aria-label="Folder for new codes" placeholder="Folder on this device (optional)" value={destination} disabled={working} maxLength={60} onChange={e => setDestination(e.target.value)} />
        {parsed.errors.length > 0 && <p role="alert" className="text-danger">{parsed.errors.slice(0, 3).join(' ')}</p>}
        {parsed.rows.length > slots && <p role="alert" className="text-danger">Remove {parsed.rows.length - slots} rows to fit your allowance.</p>}
        {!!parsed.rows.length && <ol className="max-h-40 list-decimal space-y-1 overflow-y-auto pl-6">
          {parsed.rows.map(r => <li key={r.title + '\n' + r.targetUrl} className="break-all">{r.title} <span className="text-muted">{r.targetUrl}</span></li>)}
        </ol>}
        <Button type="button" disabled={!parsed.rows.length || parsed.rows.length > slots || !!parsed.errors.length || working} onClick={save}>
          {batch ? 'Retry this batch' : 'Create ' + parsed.rows.length + (parsed.rows.length === 1 ? ' code' : ' codes')}
        </Button>
      </div>
    </details>}
    {!!codes.length && <div className="space-y-3 rounded-card border border-border bg-surface p-4">
      <div className="grid gap-2 sm:grid-cols-2">
        <Input type="search" aria-label="Find a code" placeholder="Search titles, links or destinations" value={search} onChange={e => { setSearch(e.target.value); setSelected([]) }} />
        <Select aria-label="Filter codes by folder" value={filter} onChange={e => { setFilter(e.target.value); setSelected([]) }}
          options={[{ value: '', label: 'All folders' }, { value: 'none', label: 'Unfiled' },
            ...labels.map(label => ({ value: 'f' + label, label }))]} />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" type="button" variant="secondary" disabled={!visible.length} onClick={() => setSelected(picked.length ? [] : visible.map(c => c.id))}>
          {picked.length ? 'Clear selection' : 'Select all'}
        </Button>
        <Button size="sm" type="button" variant="secondary" disabled={!choice.length} onClick={() => download('frequency-codes.csv', 'text/csv;charset=utf-8', '\uFEFF' + exportCodeList(choice, store))}>Export CSV ({choice.length})</Button>
        <Button size="sm" type="button" variant="secondary" disabled={working || !printable.length || printable.length > BATCH_LIMIT}
          onClick={() => { setError(''); setMessage(''); start(async () => {
            try { await printSheet(printable); setMessage('Open the downloaded sheet in your browser to print it.') }
            catch { setError('Could not prepare every image. Check your connection and try again.') }
          }) }}>Print sheet ({printable.length})</Button>
      </div>
      <p className="text-meta text-muted">{picked.length ? picked.length + ' selected.' : 'Export uses all visible codes.'} Print up to {BATCH_LIMIT} at once. Folders stay in this browser.</p>
      {paused > 0 && (
        <p className="text-meta text-muted" role="status">
          {paused === 1 ? 'One paused code is' : paused + ' paused codes are'} excluded from printing. CSV exports include paused codes.
        </p>
      )}
      {!!picked.length && <div className="flex flex-wrap gap-2">
        <Input className="min-w-32 flex-1" aria-label="Folder name" placeholder="New or existing folder" maxLength={60} value={name} onChange={e => setName(e.target.value)} />
        <Button type="button" size="sm" disabled={!name.trim()} onClick={() => {
          setError(''); assign(picked.map(c => c.id), name); setFilter('f' + name.trim()); setSelected([]); setName('')
        }}>Move</Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => {
          setError(''); assign(picked.map(c => c.id), ''); setFilter('none'); setSelected([])
        }}>Unfile</Button>
      </div>}
    </div>}
    {working && <p role="status" className="text-body-sm text-muted">Preparing codes…</p>}
    {error && <p role="alert" className="text-body-sm text-danger">{error}</p>}
    {message && <p role="status" className="text-body-sm text-muted">{message}</p>}
    {!visible.length && !!codes.length && <p className="text-body-sm text-muted">No matching codes. Try a different folder or search.</p>}
    <ul className="space-y-4">{visible.map(c => <li key={c.id} className="space-y-1">
      <label className="flex items-center gap-2 py-2 text-meta text-muted"><Checkbox aria-label={'Select ' + c.title} checked={selected.includes(c.id)}
        onChange={e => setSelected(e.target.checked ? [...selected, c.id] : selected.filter(i => i !== c.id))} />
        {store[c.id] || 'Unfiled'}</label>
      <ul>{children(c)}</ul>
    </li>)}</ul>
  </div>
}
