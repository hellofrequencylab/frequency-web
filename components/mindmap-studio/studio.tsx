'use client'

import { LocalTime } from '@/components/ui/local-time'
import { useEffect, useMemo, useRef, useState, type MouseEvent } from 'react'
import { useRouter } from 'next/navigation'
import { askConfirm } from '@/lib/ui/ask'
import Link from 'next/link'
import { Download, FolderOpen, Plus, Redo2, Undo2 } from 'lucide-react'
import { Button, buttonClasses } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { mapAction, saveTeamMapAction } from '@/app/(main)/apps/mindmap-studio/actions'
import { baseCapacity, type MapCapacity } from '@/lib/mindmap-studio/capacity'
import type { MapSpace, Entry, Head, Request, Summary } from '@/lib/mindmap-studio/private-maps'
import { MAX_MAP_BYTES, fromPortableFile, branch, editIdea, idea, layout, parseNotes, prune, readMap, relink, reorder, type Mindmap } from '@/lib/mindmap-studio/model'
import { answersOf, styledMap } from '@/lib/mindmap-studio/guide'
import type { SpaceColor } from '@/lib/mindmap-studio/space-colors'
import { mapImage } from '@/lib/mindmap-studio/guest'
import { Board } from './board'
import { MapCanvas } from './canvas'
import { Guide } from './guide'

// The kit field sits a step under its label text. Shape, fill and focus are the primitive's.
const field = 'mt-1.5'
const card = 'min-w-0 rounded-card bg-surface p-4 sm:p-6'
const line = 'flex flex-wrap items-center gap-2'
const example = '# Meet nearby\n- Invite friends\n- Pick a date\n# Open the doors\n- Book the room\n- Welcome guests\n# Stay connected\n- Share photos\n- Plan the next one\nPick a date → Book the room\nWelcome guests → Share photos'
const message = (error: unknown) => error instanceof Error ? error.message : 'Check your map and try again.'
const headOf = (h: Head): Head => ({ slot: h.slot, revision: h.revision, token: h.token })

function Start({ onStart, onCancel }: { onStart: (map: Mindmap) => void; onCancel?: () => void }) {
  const [name, setName] = useState('')
  const [notes, write] = useState('')
  const [split, toggle] = useState(true)
  const [error, fail] = useState('')
  const preview = useMemo(() => {
    try { return { doc: parseNotes(name, notes, split) } }
    catch (e) { return { error: message(e) } }
  }, [name, notes, split])
  const doc = preview.doc
  async function load(file?: File) {
    if (!file) return
    const legacy = /\.html?$/i.test(file.name)
    if (file.size > (legacy ? 1024 * 1024 : MAX_MAP_BYTES)) return fail('Choose a map under 96 KB or a Map Studio export under 1 MB.')
    try {
      const text = await file.text()
      if (legacy) onStart(fromPortableFile(text))
      else if (/\.json$/i.test(file.name)) onStart(readMap(JSON.parse(text)))
      else { write(text); fail('') }
    } catch { fail('Choose an exported map JSON, a portable Map Studio HTML file or notes in plain text.') }
  }
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <div className={card + ' space-y-5'}>
        <label className="block text-body-sm font-semibold">Map name
          <Input className={field} value={name} maxLength={100} placeholder="My next project" onChange={e => setName(e.target.value)} />
        </label>
        <label className="block text-body-sm font-semibold">Paste your notes
          <Textarea className={field+' resize-y leading-relaxed'} value={notes} rows={7} placeholder="Write freely or paste a list. Indent a point to nest it."
            onChange={e => { write(e.target.value); fail('') }} />
        </label>
        <p className="text-meta text-muted">Start a branch with #. Link ideas with A → B on a separate line.</p>
        <Checkbox checked={split} onChange={e => toggle(e.target.checked)} label="Split paragraphs into sentences" />
        <div className={line}>
          <Button disabled={!doc} onClick={() => doc && onStart(doc)}>{notes.trim() ? 'Use this map' : 'Start blank'}</Button>
          {!notes && <Button variant="secondary" onClick={() => { setName(name || 'Neighborhood gathering'); write(example) }}>Try an example</Button>}
          {onCancel && <Button variant="ghost" onClick={onCancel}>Cancel</Button>}
        </div>
        <div className="border-t border-border pt-3">
          <label className="block text-meta text-muted">Import map JSON, Map Studio HTML or text
            <Input type="file" variant="seamless" className="mt-2 block max-w-full text-meta" accept=".json,.txt,.md,.html" onChange={e => {
              const file = e.target.files?.[0]; e.target.value = ''; void load(file)
            }} />
          </label>
        </div>
        {(preview.error || error) && <p role="alert" className="text-body-sm">{preview.error || error}</p>}
      </div>
      <div className="min-w-0">
        <div className={line + ' mb-3 justify-between text-body-sm'}><b>Map preview</b>
          {doc && <span className="text-muted">{doc.ideas.length - 1} ideas · {doc.links.length} connections</span>}
        </div>
        {doc && <Board doc={doc} active="root" onFocus={() => {}} onChange={onStart} />}
        <p className="mt-2 text-meta text-muted">{notes.trim() ? 'Drag any idea to start editing. Save to keep this map.' : 'Add notes or try an example to see branches here.'}</p>
      </div>
    </div>
  )
}

/** A map someone else owns, opened where its owner lets this Space's team edit it. */
export type TeamDoc = { space: MapSpace; mapId: string; map: Mindmap; head: Head }

export function MindmapStudio({ profileId, team, colors = [] }: { profileId: string; team?: TeamDoc; colors?: SpaceColor[] }) {
  const router = useRouter()
  const [doc, setDoc] = useState<Mindmap | null>(team?.map ?? null)
  const editing = useRef(false)
  useEffect(() => { editing.current = !!doc }, [doc])
  const [saved, setSaved] = useState<Mindmap | null>(team?.map ?? null)
  const [head, setHead] = useState<Head | null>(team?.head ?? null)
  const [items, list] = useState<Summary[] | null>(null)
  const [busy, wait] = useState(false)
  const [notice, say] = useState('')
  const [active, focus] = useState('root')
  const [editor, openEditor] = useState(false)
  const [undo, back] = useState<Mindmap[]>([])
  const [redo, forward] = useState<Mindmap[]>([])
  const [outline, showOutline] = useState(false)
  // A new map starts with the questions. Notes and map files are the other way in.
  const [notes, fromNotes] = useState(false)
  const [asking, askAgain] = useState(false)
  const [details, showDetails] = useState(false)
  const [fit, recenter] = useState(0)
  // A save that lost to another tab or device. `latest` is the other copy, or null when the map was removed.
  const [clash, setClash] = useState<{ latest: Entry | null } | null>(null)
  const [spaces, setSpaces] = useState<MapSpace[]>([])
  const [link, showLink] = useState<{ slot: number; url: string } | null>(null)
  // What this account may keep. The server says so with every list of maps.
  const [limits, setLimits] = useState<MapCapacity>(baseCapacity)
  const dirty = !!doc && doc !== saved
  const styled = useMemo(() => doc && styledMap(doc), [doc])
  const answers = useMemo(() => doc && answersOf(doc), [doc])
  const node = doc?.ideas.find(n => n.id === active) ?? doc?.ideas[0]
  const placed = doc && layout(doc)
  const descendants = doc && node && branch(doc, node.id)
  const siblings = doc && node?.parent ? doc.ideas.filter(n => n.parent === node.parent) : []
  const place = node ? siblings.indexOf(node) : -1
  const reveal = (id: string) => { focus(id); say('') }
  useEffect(() => {
    if (!dirty) return
    function warn(e: BeforeUnloadEvent) { e.preventDefault(); e.returnValue = true }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])
  function start(next: Mindmap, tip: Head | null = null, stored = false) {
    setDoc(next); setHead(tip); setSaved(stored ? next : null)
    back([]); forward([]); reveal('root'); recenter(n => n + 1); openEditor(false); list(null); setClash(null)
    fromNotes(false); askAgain(false); showDetails(false)
  }
  /** Show the other copy without dropping this one: Undo brings the local work back, unsaved. */
  function openOther(latest: Entry) {
    if (!doc) return
    back(prev => [...prev.slice(-49), doc]); forward([])
    setDoc(latest.map); setSaved(latest.map); setHead(headOf(latest)); setClash(null)
    reveal('root'); recenter(n => n + 1)
    say('Showing revision ' + latest.revision + '. Undo brings your own changes back so you can save them.')
  }
  function change(next: Mindmap, id = active) {
    if (!doc) return
    try {
      const clean = readMap(next)
      back(prev => [...prev.slice(-49), doc]); forward([]); setDoc(clean); reveal(id)
    } catch (e) { say(message(e)) }
  }
  function followConnection(id: string) {
    if (!doc) return
    // Open only the path to the other end. Keep unrelated branches folded.
    const ancestors = new Set<string>()
    let parent = doc.ideas.find(n => n.id === id)?.parent
    while (parent) {
      ancestors.add(parent)
      parent = doc.ideas.find(n => n.id === parent)?.parent
    }
    if (doc.ideas.some(n => n.folded && ancestors.has(n.id))) {
      change({ ...doc, ideas: doc.ideas.map(n => ancestors.has(n.id) ? { ...n, folded: false } : n) }, id)
    } else reveal(id)
    recenter(n => n + 1)
    showOutline(false)
  }
  function travel(reverse: boolean) {
    const from = reverse ? undo : redo
    if (!doc || !from.length) return
    const next = from[from.length - 1]
    if (reverse) { back(from.slice(0, -1)); forward([...redo, doc]) }
    else { forward(from.slice(0, -1)); back([...undo, doc]) }
    setDoc(next); reveal(layout(next).some(n => n.id === active) ? active : 'root')
  }
  async function run(req: Request, tip?: Head) {
    if (busy) return
    wait(true); say('')
    try {
      const res = team && req.type === 'save' && req.head
        ? await saveTeamMapAction(team.space.id, team.mapId, req.head, req.map) : await mapAction(profileId, req)
      if (res.type === 'error' && res.conflict) { setClash(res.conflict); list(null); return }
      if (res.type === 'error') { say(res.message); return }
      if (res.type === 'list') { list(res.items); setLimits(res.capacity); setSpaces(res.spaces); return }
      if (res.type === 'team') {
        list(old => old?.map(v => v.slot === res.slot ? { ...v, team: res.space } : v) ?? null)
        say(res.space ? 'The team of ' + res.space.name + ' can now ' + res.space.access + ' this map.' : 'Stopped sharing. The Space can no longer open this map.'); return
      }
      if (res.type === 'share') {
        showLink({ slot: res.slot, url: location.origin + '/apps/mindmap-studio?shared=' + res.link })
        list(old => old?.map(v => v.slot === res.slot ? { ...v, shared: true } : v) ?? null)
        say(req.type === 'rotate' ? 'New view link created. The old link no longer opens this map. Copy the new one now. It is shown once.'
          : 'View link created. Copy it now. It is shown once.'); return
      }
      if (res.type === 'unshare') {
        showLink(null)
        list(old => old?.map(v => v.slot === res.slot ? { ...v, shared: false } : v) ?? null)
        say('The view link is off. It no longer opens this map.'); return
      }
      if (res.type === 'remove') {
        if (req.type === 'remove' && head?.slot === req.head.slot) { setHead(null); setSaved(null) }
        if (req.type === 'remove') list(old => old?.filter(v => v.slot !== req.head.slot) ?? null)
        if (req.type === 'remove' && link?.slot === req.head.slot) showLink(null)
        say('Removed the saved map and its revisions.'); return
      }
      if (res.type === 'read' && tip) {
        if (res.entry.revision === tip.revision && res.entry.token !== tip.token) {
          say('The saved map changed. Reopen My maps to refresh.'); return
        }
        const latest = res.entry.revision === tip.revision
        start(res.entry.map, headOf(tip), latest)
        if (!latest) say('Previewing revision ' + res.entry.revision + '. Save to restore it as a new revision.')
        return
      }
      if (res.type === 'save' && req.type === 'save') {
        setHead(headOf(res.entry)); setSaved(req.map); list(null); setClash(null)
        say(res.trimFailed ? 'Saved. A previous version still needs cleanup. Try again on the next save.' : 'Saved revision ' + res.entry.revision + (team ? '. Its owner and the team of ' + team.space.name + ' see it now.' : ' to your account.'))
      }
    } catch { say('Could not reach saved maps. Export a copy before you leave.') }
    finally { wait(false) }
  }
  async function resumeLast() {
    if (busy || team || doc) return
    wait(true)
    try {
      const maps = await mapAction(profileId, { type: 'list' })
      if (maps.type !== 'list') { say(maps.type === 'error' ? maps.message : 'Try My maps again.'); return }
      const last = maps.items[0]
      if (!last) { say('Your first saved map will appear here.'); return }
      const result = await mapAction(profileId, { type: 'read', slot: last.slot, revision: last.revision })
      if (result.type !== 'read' || result.entry.token !== last.token || result.entry.revision !== last.revision) {
        say('The saved map changed or is unavailable. Reopen My maps.'); return
      }
      // Do not replace a map started while the network request was outstanding.
      if (editing.current) { say('Your current work is still here. Open My maps to choose another.'); return }
      setLimits(maps.capacity)
      start(result.entry.map, headOf(last), true)
    } catch { say('Could not reach your saved maps. Try again when connected.') }
    finally { wait(false) }
  }
  function download(map: Mindmap, image = false) {
    const link = document.createElement('a')
    link.download = (map.ideas[0].label.replace(/[^\p{L}\p{N}]+/gu, '-') || 'mindmap') + (image ? '.svg' : '.json')
    const url = URL.createObjectURL(new Blob([image ? mapImage(map) : JSON.stringify(map)], { type: image ? 'image/svg+xml' : 'application/json' }))
    link.href = url; link.click(); setTimeout(() => URL.revokeObjectURL(url), 3000)
  }
  const leave = async () => !dirty || (await askConfirm('Discard the unsaved changes on this page?'))
  // A link waits for the answer, then goes where it was going.
  const leaveBy = (e: MouseEvent<HTMLAnchorElement>) => {
    if (!dirty) return
    e.preventDefault()
    const to = e.currentTarget.getAttribute('href')!
    void leave().then(yes => { if (yes) router.push(to) })
  }
  return (
    <section aria-label="Mindmap workspace" className="space-y-4">
      <div className={line + ' justify-between'}>
        <div className={line}>
          {!team && !doc && <Button variant="secondary" disabled={busy} onClick={() => void resumeLast()}>Resume last saved map</Button>}
          {!team && <Button variant="secondary" disabled={busy} onClick={() => items ? list(null) : void run({ type: 'list' })}>
            <FolderOpen size={17} />{items ? 'Close maps' : 'My maps'}
          </Button>}
          {doc && !editor && <>
            {!team && <Button disabled={busy} variant="secondary" onClick={() => { openEditor(true); list(null); say('') }}><Plus size={17} /> New</Button>}
            <Button variant="ghost" aria-label="Undo" disabled={!undo.length || busy} onClick={() => travel(true)}><Undo2 size={17} /></Button>
            <Button variant="ghost" aria-label="Redo" disabled={!redo.length || busy} onClick={() => travel(false)}><Redo2 size={17} /></Button>
          </>}
        </div>
        {doc && !editor && <div className={line}>
          <span className="text-meta text-muted">{dirty ? 'Unsaved changes' : 'Saved'}{head && ' · v' + head.revision}</span>
          <Button variant="secondary" aria-label="Export map" onClick={() => download(doc)}><Download size={17} /> Export editable copy</Button>
          <Button variant="secondary" onClick={() => download(doc, true)}>Download hierarchy image</Button>
          {head && !team && <Button variant="secondary" disabled={busy} onClick={() => void run({ type: 'save', head: null, map: doc })}>Save copy</Button>}
          <Button disabled={!dirty || busy} onClick={() => void run({ type: 'save', head, map: doc })}>Save map</Button>
        </div>}
      </div>
      <p className="text-body-sm text-muted" role="status">{busy ? 'Working on your maps…' : notice || (team ? 'Shared with the team of ' + team.space.name + '. Your saves change the owner\'s map for everyone. Only the owner can delete it or stop sharing.' : 'Private to your account. Keep up to ' + limits.maps + ' maps and the last ' + limits.versions + ' saved revisions of each.')}</p>
      {clash && doc && <div role="alert" className={card + ' space-y-3 border border-border-strong'}>
        <h2 className="font-semibold">{clash.latest ? 'This map was also saved somewhere else' : 'This map was removed somewhere else'}</h2>
        <p className="text-body-sm">{clash.latest
          ? 'Nothing was overwritten. Your changes are still on this page, and revision ' + clash.latest.revision + ' from ' + new Date(clash.latest.savedAt).toLocaleString() + (team ? ' is saved.' : ' is safe in your account.') + ' Choose how to keep both.'
          : 'Your changes are still on this page. ' + (team ? 'Export your copy to keep them.' : 'Save them as a new map to keep them.')}</p>
        <div className={line}>
          {clash.latest && <Button disabled={busy} onClick={() => void run({ type: 'save', head: headOf(clash.latest!), map: doc })}>
            Save mine as revision {clash.latest.revision + 1}
          </Button>}
          {!team && <Button variant="secondary" disabled={busy} onClick={() => void run({ type: 'save', head: null, map: doc })}>
            {clash.latest ? 'Save mine as a separate map' : 'Save as a new map'}
          </Button>}
          {clash.latest && <Button variant="secondary" disabled={busy} onClick={() => openOther(clash.latest!)}>Open the other version</Button>}
          <Button variant="ghost" onClick={() => download(doc)}>Export my copy</Button>
        </div>
        {clash.latest && <p className="text-meta text-muted">Saving yours as the next revision keeps the other one in {team ? 'the owner\'s history' : 'View history'}.</p>}
      </div>}
      {items && <div className={card + ' space-y-3'}>
        <div className={line + ' justify-between'}>
          <h2 className="font-semibold">My maps</h2>
          {spaces.length > 0 && <Link className="py-2.5 text-body-sm text-primary underline" href="/apps/mindmap-studio/team"
            onClick={leaveBy}>Maps shared with my Spaces</Link>}
        </div>
        {!items.length && <p>Save your first map to open it on another device.</p>}
        {items.map(item => <div key={item.slot} className={line + ' justify-between border-t border-border pt-3'}>
          <button className="max-w-full text-left font-semibold text-primary [overflow-wrap:anywhere]" type="button" disabled={busy} onClick={async () => {
            if (await leave()) void run({ type: 'read', slot: item.slot, revision: item.revision }, item)
          }}>{item.title} · v{item.revision}</button>
          <span className="text-meta text-muted"><LocalTime iso={item.savedAt} /></span>
          <div className={line}>
            {item.revisions.length > 1 && <Select wrapperClassName={field + ' max-w-40'} aria-label={'History of ' + item.title} value="" disabled={busy}
              onChange={async e => {
                const revision = Number(e.target.value)
                if (revision && await leave()) void run({ type: 'read', slot: item.slot, revision }, item)
              }}>
              <option value="">View history</option>
              {item.revisions.slice(1).map(revision => <option key={revision} value={revision}>Revision {revision}</option>)}
            </Select>}
            <p className="text-body-sm text-muted">Signed-in members with the view link can see all branch notes and links in your latest saved map until you turn it off.</p>
            {item.shared
              ? <>
                <Button variant="secondary" disabled={busy} aria-label={'Turn off view link for ' + item.title}
                  onClick={() => void run({ type: 'unshare', slot: item.slot })}>Turn off link</Button>
                <Button variant="secondary" disabled={busy} aria-label={'Replace view link for ' + item.title}
                  onClick={() => void run({ type: 'rotate', head: headOf(item) })}>Replace link</Button>
              </>
              : <Button variant="secondary" disabled={busy} aria-label={'Create view link for ' + item.title}
                onClick={() => void run({ type: 'share', head: headOf(item) })}>Create view link</Button>}
            {item.team
              ? <Button variant="secondary" disabled={busy} aria-label={'Stop sharing ' + item.title + ' with ' + (item.team.name || 'a Space you left') + ', team can ' + item.team.access}
                onClick={() => void run({ type: 'unteam', slot: item.slot })}>Stop sharing with {item.team.name || 'a Space you left'} (can {item.team.access})</Button>
              : spaces.length > 0 && <Select wrapperClassName={field + ' max-w-48'} aria-label={'Share ' + item.title + ' with a Space'} value="" disabled={busy}
                onChange={async e => {
                  const [access, id] = e.target.value.split(':')
                  const space = spaces.find(s => s.id === id)
                  const can = access === 'edit'
                    ? 'They see the latest saved revision, notes included, and their saves change your map. Earlier revisions stay in your history.'
                    : 'They see the latest saved revision, notes included. Only you can change it.'
                  if (space && await askConfirm('Let everyone on the team of ' + space.name + ' ' + access + ' “' + item.title + '”? ' + can + ' The map is erased if your account is.')) {
                    void run({ type: 'team', head: headOf(item), spaceId: space.id, access: access === 'edit' ? 'edit' : 'view' })
                  }
                }}>
                <option value="">Share with a Space</option>
                {spaces.flatMap(s => (['view', 'edit'] as const).map(access => <option key={access + s.id} value={access + ':' + s.id}>{s.name}: team can {access}</option>))}
              </Select>}
            <Link className={buttonClasses('secondary')} href={'/apps/mindmap-studio/to-dos?map=' + item.slot}
              aria-label={'Review to-dos from ' + item.title} onClick={leaveBy}>To-dos</Link>
            <Button variant="ghost" disabled={busy} onClick={async () => {
              if (await askConfirm('Delete “' + item.title + '” and all of its saved revisions? This cannot be undone.')) {
                void run({ type: 'remove', head: headOf(item) })
              }
            }}>Delete</Button>
          </div>
          {link?.slot === item.slot && <label className="block w-full text-meta">View link for {item.title}
            <Input className={field} readOnly value={link.url} onFocus={e => e.target.select()} />
            <span className="mt-1 block text-muted">Any signed-in member with this link can view the latest saved revision, notes included, until you turn it off. They cannot change it.</span>
          </label>}
        </div>)}
      </div>}
      <div inert={busy} className={busy ? 'opacity-60' : ''}>
        {!doc || editor
          ? notes
            ? <Start onCancel={() => fromNotes(false)} onStart={async next => { if (await leave()) start(next) }} />
            : <Guide colors={colors} onNotes={() => fromNotes(true)} onCancel={doc ? () => openEditor(false) : undefined} onDone={async next => { if (await leave()) start(next) }} />
          : asking && answers
          ? <Guide first={answers} colors={colors} onCancel={() => askAgain(false)} onDone={next => { change(next, 'root'); askAgain(false) }} />
          : styled && !details
          ? <div className="space-y-3">
            <div className={line + ' justify-between'}>
              <h2 className="max-w-full font-semibold [overflow-wrap:anywhere]">{doc.ideas[0].label}</h2>
              <div className={line}>
                {answers && <Button size="sm" variant="secondary" onClick={() => askAgain(true)}>Change my answers</Button>}
                <Button size="sm" variant="secondary" onClick={() => showDetails(true)}>Edit details</Button>
              </div>
            </div>
            <MapCanvas map={styled} className="h-[clamp(32rem,78vh,60rem)]" />
          </div> :
          node && placed && descendants && <div className="space-y-3">
            <div className={line + ' justify-between'}>
              <h2 className="max-w-full font-semibold [overflow-wrap:anywhere]">{doc.ideas[0].label} · {doc.ideas.length} nodes</h2>
              <div className={line}>
                {styled && <Button size="sm" variant="primarySoft" onClick={() => showDetails(false)}>View styled map</Button>}
                <Button size="sm" variant="secondary" onClick={() => showOutline(!outline)}>{outline ? 'View map' : 'Outline'}</Button>
                <Button size="sm" variant="secondary" onClick={() => {
                  if (doc.ideas.some(n => n.dx || n.dy)) change({ ...doc, ideas: doc.ideas.map(n => ({ ...n, dx: 0, dy: 0 })) })
                  recenter(n => n + 1)
                }}>Auto arrange</Button>
                <Button size="sm" variant="secondary" onClick={() => {
                  const fold = !doc.ideas.some(n => n.folded)
                  change({ ...doc, ideas: doc.ideas.map(n => ({ ...n, folded: fold && n.id !== 'root' && doc.ideas.some(i => i.parent === n.id) })) }, 'root')
                  recenter(n => n + 1)
                }}>{doc.ideas.some(n => n.folded) ? 'Expand all' : 'Fold branches'}</Button>
              </div>
            </div>
            <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_20rem]">
              <div className="min-w-0">
                {outline ? <div className={card + ' max-h-[58vh] space-y-1 overflow-auto'}>
                  {placed.map(n => <div key={n.id} className={'rounded-card ' + (n.id === active ? 'bg-primary-bg text-primary' : 'text-text')}>
                    <button aria-current={n.id === active || undefined} className="block min-h-11 w-full rounded-card py-2 pr-2 text-left [overflow-wrap:anywhere]"
                      style={{ paddingLeft: Math.min(9, n.depth) * 14 + 12 }} onClick={() => reveal(n.id)}>{n.label}{n.folded && ' +' + n.children}</button>
                  </div>)}
                </div> : <Board key={fit} doc={doc} active={node.id} onFocus={reveal} onChange={change} />}
                <p className="mt-2 text-meta text-muted">Drag an idea or use arrow keys to move its branch. Drag the canvas to pan. Dashed lines connect ideas across branches.</p>
              </div>
              <aside className={card + ' space-y-4'}>
                <div className={line + ' justify-between'}>
                  <b>{node.id === 'root' ? 'Map center' : 'Selected idea'}</b>
                  {descendants.size > 1 && <Button variant="secondary" size="sm" onClick={() => change(editIdea(doc, node.id, { folded: !node.folded }))}>
                    {node.folded ? 'Expand' : 'Collapse'}
                  </Button>}
                </div>
                <form className="space-y-2" onSubmit={e => {
                  e.preventDefault()
                  const form = e.currentTarget
                  const text = String(new FormData(form).get('child') ?? '').trim()
                  if (!text || doc.ideas.length >= 240) return say('Use a short label. This map fits 240 nodes.')
                  const child = idea(crypto.randomUUID(), node.id, text)
                  const next = editIdea(doc, node.id, { folded: false })
                  change({ ...next, ideas: [...next.ideas, child] }, child.id)
                  form.reset(); recenter(n => n + 1)
                }}>
                  <Input className={field} name="child" placeholder="New idea" aria-label="New idea" maxLength={100} required />
                  <Button size="sm" type="submit" variant="primarySoft">Add branch</Button>
                </form>
                <form key={JSON.stringify(node)} className="space-y-2" onSubmit={e => {
                  e.preventDefault()
                  const f = new FormData(e.currentTarget)
                  const parent = node.parent && String(f.get('parent'))
                  const next = editIdea(doc, node.id, { label: String(f.get('label')), note: String(f.get('note')),
                    url: String(f.get('url')), parent, ...(node.parent === parent ? {} : { dx: 0, dy: 0 }) })
                  if (parent && node.parent !== parent) {
                    const visible = { ...next, ideas: next.ideas.map(n => ({ ...n, folded: false })) }
                    change(visible); recenter(n => n + 1)
                  } else change(next)
                }}>
                  <label className="block text-meta">Label<Input className={field} name="label" defaultValue={node.label} maxLength={100} required /></label>
                  <label className="block text-meta">Notes<Textarea className={field} rows={2} name="note" defaultValue={node.note} maxLength={3000} /></label>
                  <label className="block text-meta">Link<Input className={field} name="url" type="url" placeholder="https://" maxLength={1024} defaultValue={node.url} /></label>
                  {node.url && <a className="block text-body-sm text-primary underline" href={node.url} target="_blank" rel="noopener noreferrer">Open link</a>}
                  {node.parent && <label className="block text-meta">Parent<Select wrapperClassName={field} name="parent" defaultValue={node.parent}>
                    {doc.ideas.filter(n => !descendants.has(n.id)).map(n => <option key={n.id} value={n.id}>{n.label}</option>)}
                  </Select></label>}
                  <Button size="sm" type="submit">Apply edits</Button>
                </form>
                <details className="border-t border-border pt-3 text-body-sm">
                  <summary className="cursor-pointer py-2.5 font-semibold">Connections ({doc.links.filter(l => l.from === node.id || l.to === node.id).length})</summary>
                  {doc.links.map((l, index) => {
                    if (l.from !== node.id && l.to !== node.id) return null
                    const peer = doc.ideas.find(n => n.id === (l.from === node.id ? l.to : l.from))!
                    return <div key={index + l.from + l.to + l.label} className="border-b border-border pb-2">
                      <div className={line}>
                        <button type="button" className="min-h-11 text-left text-primary underline [overflow-wrap:anywhere]"
                          aria-label={'Go to ' + peer.label} onClick={() => followConnection(peer.id)}>
                          {l.from === node.id ? '→ ' : '← '}{peer.label} {l.label && '· ' + l.label}
                        </button>
                        <Button variant="ghost" size="sm" aria-label={'Reverse connection with ' + peer.label}
                          onClick={() => change(relink(doc, index, { reverse: true }))}>Reverse</Button>
                        <Button variant="ghost" size="sm" onClick={() => change({ ...doc, links: doc.links.filter(other => other !== l) })}>Unlink</Button>
                      </div>
                      <form className={line} onSubmit={e => {
                        e.preventDefault()
                        change(relink(doc, index, { label: String(new FormData(e.currentTarget).get('relation') ?? '') }))
                      }}>
                        <Input className={field + ' max-w-44'} name="relation" aria-label={'Label for connection with ' + peer.label}
                          maxLength={80} defaultValue={l.label} placeholder="How are they related?" />
                        <Button variant="secondary" size="sm" type="submit" aria-label={'Relabel connection with ' + peer.label}>Relabel</Button>
                      </form>
                    </div>
                  })}
                  <form key={node.id} className="mt-3 space-y-2" onSubmit={e => {
                    e.preventDefault()
                    const f = new FormData(e.currentTarget)
                    change({ ...doc, links: [...doc.links, { from: node.id, to: String(f.get('target')), label: String(f.get('relation')) }] })
                    e.currentTarget.reset()
                  }}>
                    <Select wrapperClassName={field} name="target" aria-label="Connect to" required>
                      <option value="">Connect to…</option>
                      {doc.ideas.filter(n => n.id !== node.id).map(n => <option value={n.id} key={n.id}>{n.label}</option>)}
                    </Select>
                    <Input className={field} name="relation" aria-label="Connection label" maxLength={80} placeholder="How are they related?" />
                    <Button variant="secondary" size="sm" type="submit">Connect ideas</Button>
                  </form>
                </details>
                {node.parent && siblings.length > 1 && <div className={line} role="group" aria-label="Branch order">
                  <Button variant="secondary" size="sm" disabled={place <= 0} onClick={() => change(reorder(doc, node.id, -1))}>Move earlier</Button>
                  <Button variant="secondary" size="sm" disabled={place === siblings.length - 1} onClick={() => change(reorder(doc, node.id, 1))}>Move later</Button>
                  <span className="text-meta text-muted">{place + 1} of {siblings.length} around this branch</span>
                </div>}
                {node.parent && !team && <div className="border-t border-border pt-3 text-body-sm">
                  {head && !dirty
                    ? <Link className={buttonClasses('secondary', 'sm')} href={'/apps/mindmap-studio/to-dos?map=' + head.slot + '&idea=' + encodeURIComponent(node.id)}>Propose a to-do</Link>
                    : <p className="text-muted">Save this map to propose a to-do from this branch.</p>}
                </div>}
                {node.parent && <Button variant="ghost" size="sm" onClick={async () => {
                  if (await askConfirm('Remove this branch and its connections (' + descendants.size + ' nodes)?')) change(prune(doc, node.id), node.parent!)
                }}>Remove branch</Button>}
              </aside>
            </div>
          </div>}
      </div>
    </section>
  )
}
