'use client'

import type { ReactNode } from 'react'
import Link from 'next/link'
import { useCallback, useMemo, useDeferredValue, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { resultCounter } from '@/lib/apps/tool-result'
import { observe } from '@/lib/analytics/observe'
import { Board } from '@/components/mindmap-studio/board'
import { MapCanvas } from '@/components/mindmap-studio/canvas'
import { Guide } from '@/components/mindmap-studio/guide'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { mapAction } from '@/app/(main)/apps/mindmap-studio/actions'
import { branch, editIdea, idea, prune, readMap, reorder, type Mindmap } from '@/lib/mindmap-studio/model'
import { answersOf, buildMap, styledMap, type Answers } from '@/lib/mindmap-studio/guide'
import { mapImage, outlineMap, outlineRows, showcase, workshop } from '@/lib/mindmap-studio/guest'
import style from './tools.module.css'

function measure(
  kind:
    | 'tool_view'
    | 'task_start'
    | 'result_ready'
    | 'device_save'
    | 'save_requested'
    | 'save_confirmed'
    | 'map_edit',
  sample: boolean,
  action: 'entry' | 'return' | 'edit' | 'svg' | 'json' | 'save' = 'entry',
) {
  observe(kind, { tool: 'maps', sample, action }, { surface: 'tools', path: '/tools/mindmap' })
}
const ready = () => true
const initial = () => false
const key = 'fq:mindmap:local:v1'
const notify = () => window.dispatchEvent(new Event('storage'))
function listen(cb: () => void) {
  window.addEventListener('storage', cb)
  return () => window.removeEventListener('storage', cb)
}
function deviceCopy() {
  try {
    return localStorage.getItem(key)
  } catch {
    return null
  }
}
function download(content: string, type: string, name: string) {
  const anchor = document.createElement('a')
  const url = URL.createObjectURL(new Blob([content], { type }))
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

// The public copy of the renderer (app/(marketing)/tools/mindmap/canvas): guests have no session to frame the member one.
const canvas = '/tools/mindmap/canvas'
const example = styledMap(buildMap(showcase))!

type State = { map: Mindmap; active: string; sample: boolean }
type Owner = { id: string; name: string }
function BranchPreview({ text }: { text: string }) {
  const input = useDeferredValue(text)
  const sample = !input.trim()
  const rows = useMemo(() => {
    try {
      return outlineRows(outlineMap(sample ? workshop : input))
    } catch {
      return null
    }
  }, [input, sample])
  return (
    <>
      <span className="label">{sample ? 'Editable example' : 'Your outline'}</span>
      {rows ? (
        <div className={style.tree}>
          <h2>{rows[0].label}</h2>
          <ul>
            {rows.slice(1, 9).map((row) => (
              <li key={row.id} style={{ marginInlineStart: Math.min(4, row.depth - 1) * 1.35 + 'rem' }}>
                {row.label}
              </li>
            ))}
          </ul>
          {rows.length > 9 && <p>And {rows.length - 9} more in the editor</p>}
        </div>
      ) : (
        <p>Check the title, line lengths and indentation before making your map.</p>
      )}
      {sample && <p>Indent “Find a room” under “Venue” to make it part of that branch.</p>}
    </>
  )
}

export function GuestStudio({ owner, features, start = 'questions' }: {
  owner: Owner | null
  features?: ReactNode
  /** Which door is open on arrival. /tools/mindmap?start=notes opens Paste notes, server-rendered, so an early paste
   *  is read (early-input.test.tsx). */
  start?: 'questions' | 'notes'
}) {
  const [draft, set] = useState<State | null>(null)
  const [past, remember] = useState<State[]>([])
  const [text, preview] = useState('')
  const paste = useRef<HTMLTextAreaElement>(null)
  // A browser can accept a paste before React attaches the change handler.
  const attachOutline = useCallback((el: HTMLTextAreaElement | null) => {
    paste.current = el
    if (el?.value) preview(el.value)
  }, [])
  const [message, say] = useState('')
  const [busy, wait] = useState(false)
  const [saved, mark] = useState<Mindmap | null>(null)
  const [confirm, ask] = useState<'device' | 'discard' | 'account' | null>(null)
  const [version, track] = useState<string | null>(null)
  // Questions first: they make the styled map. Notes make a plain outline map.
  const [door, open] = useState<'questions' | 'notes'>(start)
  // Set while a finished guided map is being answered again.
  const [redo, answer] = useState<Answers | null>(null)
  const label = useRef<HTMLInputElement>(null)
  const hydrated = useSyncExternalStore(listen, ready, initial)
  const seen = useRef(false)
  // Undo and subsequent edits belong to the original attempt. Imports and reopens start a new one.
  const results = useRef(new WeakMap<Mindmap, ReturnType<typeof resultCounter>>())
  useEffect(() => {
    if (!seen.current) {
      seen.current = true
      measure('tool_view', false)
    }
  }, [])
  const device = useSyncExternalStore(listen, deviceCopy, () => null)
  const doc = draft?.map,
    node = doc?.ideas.find((v) => v.id === draft?.active)
  const excluded = doc && node ? branch(doc, node.id) : new Set<string>()
  const siblings = doc?.ideas.filter((n) => n.parent === node?.parent) ?? []
  function change(
    make: () => Mindmap,
    active = 'root',
    sample = draft?.sample ?? false,
    source: 'return' | 'entry' | 'edit' = draft ? 'edit' : 'entry',
  ) {
    if (source !== 'edit') measure('task_start', sample, source)
    try {
      const map = readMap(make())
      const sameAttempt = source === 'edit' && draft ? results.current.get(draft.map) : undefined
      results.current.set(map, sameAttempt ?? resultCounter('maps', sample))
      measure(source === 'edit' ? 'map_edit' : 'result_ready', sample, source)
      if (draft) remember([...past.slice(-29), draft])
      set({ map, active: map.ideas.some((n) => n.id === active) ? active : 'root', sample })
      say('')
      ask(null)
      if (!draft) preview('')
      if (!draft)
        requestAnimationFrame(() => label.current?.focus({ preventScroll: window.innerWidth > 760 }))
      return true
    } catch (e) {
      say(e instanceof Error ? e.message : 'Check your outline.')
      return false
    }
  }
  function select(id: string) {
    if (!draft) return
    set({ ...draft, active: id })
    requestAnimationFrame(() => {
      label.current?.focus({ preventScroll: window.innerWidth > 760 })
      label.current?.select()
    })
  }
  function openDevice() {
    try {
      if (!device || device !== deviceCopy()) throw Error()
      const raw = JSON.parse(device)
      if (change(() => readMap(raw.map), raw.active, !!raw.sample, 'return')) track(device)
    } catch {
      say('This draft could not open. Try an editable file instead.')
    }
  }
  function storeLocal(remove = false) {
    try {
      if (deviceCopy() !== device) {
        say('The saved copy changed in another tab. Reopen it before replacing it.')
        return
      }
      if (remove) {
        localStorage.removeItem(key)
        track(null)
        say('Removed the copy on this device.')
      } else if (draft) {
        const next = JSON.stringify(draft)
        localStorage.setItem(key, next)
        measure('device_save', draft.sample, 'save')
        track(next)
        say('Saved on this device. Return here and choose Reopen draft.')
      }
      ask(null)
      notify()
    } catch {
      say('Browser storage is unavailable. Download an editable copy before closing.')
    }
  }
  async function save() {
    if (!owner || !doc || busy) return
    wait(true)
    ask(null)
    try {
      measure('save_requested', !!draft?.sample, 'save')
      const reply = await mapAction(owner.id, { type: 'save', head: null, map: doc })
      if (reply.type === 'save') {
        mark(doc)
        measure('save_confirmed', !!draft?.sample, 'save')
        say('Saved privately in My maps.')
      } else say(reply.type === 'error' ? reply.message : 'Check My maps before trying again.')
    } catch {
      say('Save could not be confirmed. Check My maps before retrying. Your draft is still here.')
    } finally {
      wait(false)
    }
  }
  const outline = doc ? outlineRows(doc) : []
  // A map made from the questions is drawn by the system map's renderer. Notes and hand-grown maps stay a board.
  const styled = doc ? styledMap(doc) : null
  const answers = doc ? answersOf(doc) : null
  return (
    <section className={style.wrap + ' ' + style.workspace} data-private="true">
      <Link className="label" href="/tools">
        All tools
      </Link>
      <h1 className={'h-l ' + style.title}>
        Mindmap <em>Studio</em>
      </h1>
      <p className="body-l">
        Answer a few questions and watch your business, product or project draw itself as a map. Use your own
        colors and download it. No account needed.
      </p>
      {device && (
        <div className={style.row}>
          <Button variant="secondary" className="btn-ghost" onClick={openDevice} disabled={busy}>
            Reopen draft
          </Button>
          <Button variant="ghost" onClick={() => ask('discard')}>
            Delete device copy
          </Button>
        </div>
      )}
      {confirm === 'discard' && (
        <div className={style.row}>
          Remove the saved draft from this browser?
          <Button onClick={() => storeLocal(true)}>Delete copy</Button>
          <Button variant="secondary" className="btn-ghost" onClick={() => ask(null)}>
            Cancel
          </Button>
        </div>
      )}
      <div role="status" aria-live="polite">
        {message}
      </div>
      {!draft && (
        <>
          <figure className={style.stage}>
            <MapCanvas map={example} src={canvas} className={style.canvas} />
            <figcaption>
              <span className="label">A finished map</span> Moonlight Supper Club, made from the questions below.
              Choose a part to open it, or switch between Exchange, Cycle, Orbit and Tree.
            </figcaption>
          </figure>
          <div className={style.doors} role="group" aria-label="How do you want to start?">
            <Button
              variant={door === 'questions' ? 'primary' : 'secondary'}
              className={door === 'questions' ? undefined : 'btn-ghost'}
              aria-pressed={door === 'questions'}
              onClick={() => open('questions')}
            >
              Answer questions
            </Button>
            <Button
              variant={door === 'notes' ? 'primary' : 'secondary'}
              className={door === 'notes' ? undefined : 'btn-ghost'}
              aria-pressed={door === 'notes'}
              onClick={() => open('notes')}
            >
              Paste notes
            </Button>
          </div>
          {door === 'questions' && (
            <div className={style.guide}>
              <Guide
                colors={[]}
                anyColor
                canvas={canvas}
                onNotes={() => open('notes')}
                onDone={(doc) => change(() => doc)}
              />
            </div>
          )}
          {door === 'notes' && (
            <div className={style.split}>
              <div className={style.card}>
                <h2>Paste your outline</h2>
                <label>
                  First line for the title. Indent each level with spaces.
                  <Textarea
                    rows={7}
                    ref={attachOutline}
                    onChange={(e) => preview(e.target.value)}
                    maxLength={30000}
                    placeholder={workshop}
                  />
                </label>
                <div className={style.row}>
                  <Button
                    disabled={!hydrated}
                    onClick={() => change(() => outlineMap(paste.current?.value ?? ''))}
                  >
                    Make my map
                  </Button>
                  <Button
                    variant="secondary"
                    className="btn-ghost"
                    disabled={!hydrated}
                    onClick={() => change(() => outlineMap('New map'))}
                  >
                    Start blank
                  </Button>
                </div>
              </div>
              <div className={style.card}>
                <BranchPreview text={text} />
                <Button
                  variant="secondary"
                  className="btn-ghost"
                  disabled={!hydrated}
                  onClick={() => change(() => outlineMap(workshop), 'n2', true)}
                >
                  Try the workshop map
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      {doc && node && draft && (
        <>
          <div className={style.row}>
            <span className="label">
              {draft.sample ? 'Workshop example' : 'Your map'} · {doc.ideas.length} ideas
            </span>
            <Button
              variant="secondary"
              className="btn-ghost"
              disabled={!past.length || busy}
              onClick={() => {
                set(past.at(-1)!)
                remember(past.slice(0, -1))
                say('Last edit undone.')
                ask(null)
              }}
            >
              Undo
            </Button>
            <Button
              variant="secondary"
              className="btn-ghost"
              disabled={busy}
              onClick={() => {
                download(mapImage(doc), 'image/svg+xml', 'mindmap.svg')
                results.current.get(doc)?.('svg')
                say('Image download started. Only branch labels are included.')
              }}
            >
              Download image
            </Button>
            <Button
              variant="secondary"
              className="btn-ghost"
              onClick={() => {
                download(JSON.stringify(doc), 'application/json', 'mindmap.json')
                results.current.get(doc)?.('json')
                say('Editable download started. Includes notes and links.')
              }}
            >
              Save editable copy
            </Button>
          </div>
          {redo ? (
            <div className={style.guide}>
              <Guide
                first={redo}
                colors={[]}
                anyColor
                canvas={canvas}
                onCancel={() => answer(null)}
                onDone={(next) => {
                  if (change(() => next)) answer(null)
                }}
              />
            </div>
          ) : (
            styled && (
              <figure className={style.stage}>
                <MapCanvas map={styled} src={canvas} className={style.canvas} />
                <figcaption>
                  Switch styles with the bar at the top of the map. Export, in its corner, downloads a picture, an
                  editable diagram or the outline.{' '}
                  {answers && (
                    <Button variant="secondary" className="btn-ghost" size="sm" onClick={() => answer(answers)}>
                      Change my answers
                    </Button>
                  )}
                </figcaption>
              </figure>
            )
          )}
          {styled && !redo && <h2 className={style.subhead}>Fine-tune the branches</h2>}
          <div className={style.split}>
            <div className={style.board}>
              <Board doc={doc} active={node.id} onFocus={select} onChange={(m) => change(() => m, node.id)} />
            </div>
            <div className={style.card}>
              <h2>Edit a branch</h2>
              <form
                key={node.id + node.label}
                onSubmit={(e) => {
                  e.preventDefault()
                  const text = String(new FormData(e.currentTarget).get('label') ?? '').trim()
                  if (text && change(() => editIdea(doc, node.id, { label: text }), node.id))
                    requestAnimationFrame(() => label.current?.focus())
                }}
              >
                <label>
                  Branch name
                  <Input ref={label} required name="label" maxLength={100} defaultValue={node.label} />
                </label>
                <Button type="submit">Rename</Button>
              </form>
              {node.parent && (
                <label>
                  Move under
                  <Select
                    variant="seamless"
                    value={node.parent}
                    onChange={(e) =>
                      change(() => editIdea(doc, node.id, { parent: e.target.value, dx: 0, dy: 0 }), node.id)
                    }
                  >
                    {outline
                      .filter((n) => !excluded.has(n.id))
                      .map((n) => (
                        <option key={n.id} value={n.id}>
                          {n.label}
                        </option>
                      ))}
                  </Select>
                </label>
              )}
              <div className={style.row}>
                {([-1, 1] as const).map((step) => (
                  <Button
                    variant="secondary"
                    className="btn-ghost"
                    key={step}
                    disabled={!siblings[siblings.indexOf(node) + step]}
                    onClick={() => change(() => reorder(doc, node.id, step), node.id)}
                  >
                    {step === 1 ? 'Move down' : 'Move up'}
                  </Button>
                ))}
                <Button
                  variant="secondary"
                  className="btn-ghost"
                  onClick={() => {
                    const id = crypto.randomUUID()
                    const parent = editIdea(doc, node.id, { folded: false })
                    if (
                      change(
                        () => ({ ...parent, ideas: [...parent.ideas, idea(id, node.id, 'New idea')] }),
                        id,
                      )
                    )
                      requestAnimationFrame(() => {
                        label.current?.focus()
                        label.current?.select()
                      })
                  }}
                >
                  Add branch
                </Button>
                {node.parent && (
                  <Button variant="ghost" onClick={() => change(() => prune(doc, node.id), node.parent!)}>
                    Remove branch
                  </Button>
                )}
              </div>
              <h2>Outline</h2>
              <div className={style.outline}>
                {outline.map((n) => (
                  <button
                    type="button"
                    key={n.id}
                    aria-pressed={n.id === node.id}
                    style={{ paddingInlineStart: Math.min(n.depth, 6) * 0.8 + 0.5 + 'rem' }}
                    onClick={() => select(n.id)}
                  >
                    {n.depth > 0 ? '↳ ' : ''}
                    {n.label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <p>
            Images show the hierarchy. Editable files include notes and links. This tab loses unsaved changes
            when you leave.
          </p>
          <div className={style.row}>
            <Button variant="secondary" className="btn-ghost" onClick={() => ask('device')}>
              Keep on this device
            </Button>
            {owner ? (
              <Button disabled={busy || saved === doc} onClick={() => ask('account')}>
                Save to Frequency
              </Button>
            ) : device === JSON.stringify(draft) ? (
              <Link href="/sign-in?next=%2Ftools%2Fmindmap">Sign in to save privately</Link>
            ) : (
              <span>Keep a copy on this device before signing in.</span>
            )}
            {owner && <Link href="/apps/mindmap-studio">Open My maps</Link>}
          </div>
          {confirm === 'device' && (
            <div className={style.card}>
              <p>
                Anyone using this browser can reopen this draft, including notes and links. It stays here
                until deleted or browser data is cleared.
                {device && ' This replaces the previous device copy.'}
              </p>
              {device && version && version !== device ? (
                <p>Another tab changed the stored copy. Export this one before reopening.</p>
              ) : (
                <Button onClick={() => storeLocal()}>Confirm device save</Button>
              )}
              <Button variant="secondary" className="btn-ghost" onClick={() => ask(null)}>
                Cancel
              </Button>
            </div>
          )}
          {confirm === 'account' && owner && (
            <div className={style.card}>
              <p>
                Save a new private copy for {owner.name}? This includes notes and links and leaves your device
                copy alone.
              </p>
              <Button disabled={busy} onClick={() => void save()}>
                Confirm private save
              </Button>
              <Button variant="secondary" className="btn-ghost" onClick={() => ask(null)}>
                Cancel
              </Button>
            </div>
          )}
          <Button
            variant="ghost"
            disabled={busy}
            onClick={() => {
              set(null)
              remember([])
              answer(null)
              ask(null)
              say('Tab draft cleared.')
              mark(null)
              track(null)
            }}
          >
            Discard tab draft
          </Button>
        </>
      )}
      <div className={style.row}>
        <label>
          Open editable copy (.json)
          <input
            type="file"
            accept=".json,application/json"
            disabled={busy}
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              try {
                if (file.size > 1024 * 1024) throw Error()
                const map = readMap(JSON.parse(await file.text()))
                change(() => map, 'root', false, 'return')
              } catch {
                say('Choose a valid Mindmap Studio JSON file under 1 MB. Your current map is unchanged.')
              }
            }}
          />
        </label>
        <Link href="/help">Get help</Link>
      </div>
      {features}
    </section>
  )
}
