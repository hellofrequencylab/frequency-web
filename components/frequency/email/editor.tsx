'use client'

import Link from 'next/link'
import { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { fieldsForBlock, safeImageUrl, type FieldDef } from '@/lib/entity-blocks/block-content'
import { suggestEmailParagraph } from '@/lib/spaces/email-paragraph-actions'
import { listEditorCircles, listEditorEvents, listEditorProducts, type EditorEvent, type EditorPick } from '@/lib/spaces/email-editor-actions'
import { PARAGRAPH_TONES, TONE_LABEL, type ParagraphTone } from '@/lib/ai/email-paragraph-core'
import {
  ADD_GROUPS,
  ADD_CHOICES,
  LINE_TYPES,
  RICH_TYPES,
  blockName,
  checksLine,
  escapeText,
  findChoices,
  galleryPhotos,
  plainWords,
  saveWords,
  veraLineFor,
  type AddChoice,
  type EditorBlock,
  type EditorCheck,
} from '@/lib/spaces/email-editor-core'
import { LoomImagePopup, SpaceEmailImages } from '@/modules/email-design/client'
import { useEmailEditor, type EditorInput, type EmailEditor } from './use-email-editor'
import { BlockBody, BlockTip, FormatTip, SlashMenu, choiceGlyph, slashCount, slashPick } from './editor-blocks'
import { Icon } from './icons'
import { BlockLook, lookData } from './block-look'
import { EmailReviewPanel } from './review'
import { useWriterHost } from './writer-host'
import { KitInput } from './kit-field'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'

// THE EMAIL EDITOR (EMAIL-192, canvas D3 Write + states, D4 blocks + Vera, P3 / P4 / P5 phone). One editor for every
// Space email. Desktop: the header (back, title, save words, undo, redo, Plain or Theme, Preview, Review and send
// which opens Review over the editor, EMAIL-193),
// the email on its stage, the Checks / Design / Vera panel. Phone: the bar, the email, the bottom bar that changes
// with what is picked, and the sheets. Both read one state (use-email-editor.ts). Class names are the canvas's.
// EMAIL-202: the same editor opens a sequence step (`step`): To reads "People in this sequence", there is no look to
// pick and no Review and send (the sequence sends it), and Done goes back to the sequence. EMAIL-203: a Frequency
// subscriber series email (`step="nurture"`) is the same, without a preview line (those emails have none).

export interface EditorBrand {
  name: string
  logo: string | null
  /** The footer's postal line, or null when the Space has none yet (the send adds the platform's). */
  address: string | null
  /** EMAIL-238: the Space's email colors and faces (its theme, its accent, its Email settings), so the Theme look on
   *  the page is the email people get. Absent draws the Frequency look. */
  paint?: EditorPaint | null
}

/** The literal colors the send paints with (lib/spaces/email-colors.ts spaceEmailBrand), plus the theme's corners and
 *  heading face. Set as custom properties on the email in the editor; email-pages.css reads them. */
export interface EditorPaint {
  canvas: string
  surface: string
  text: string
  heading: string
  muted: string
  border: string
  accent: string
  onAccent: string
  accentInk: string
  accentSoft: string
  /** Bold: square corners and condensed caps headings. */
  square?: boolean
  /** Wildheart: a serif heading face. */
  serif?: boolean
  /** Email settings "Heading font: Same as the words". */
  sansHeadings?: boolean
}

/** The paint as custom properties on the email article. */
function paintVars(p: EditorPaint | null | undefined): CSSProperties | undefined {
  if (!p) return undefined
  return {
    '--em-canvas': p.canvas,
    '--em-surface': p.surface,
    '--em-text': p.text,
    '--em-heading': p.heading,
    '--em-muted': p.muted,
    '--em-border': p.border,
    '--em-accent': p.accent,
    '--em-on-accent': p.onAccent,
    '--em-accent-ink': p.accentInk,
    '--em-accent-soft': p.accentSoft,
  } as CSSProperties
}

/** The class that turns the paint on, with the theme's corners and heading face. */
function paintData(p: EditorPaint | null | undefined): Record<string, string> {
  if (!p) return {}
  const d: Record<string, string> = { 'data-paint': '' }
  if (p.square) d['data-square'] = ''
  if (p.serif) d['data-serif'] = ''
  if (p.sansHeadings) d['data-sansh'] = ''
  return d
}

type Tab = 'checks' | 'design' | 'vera'
type Sheet = null | 'add' | 'look' | 'checks' | 'vera' | 'envelope' | 'event' | 'block'
interface VeraState {
  nid: string
  status: 'thinking' | 'done' | 'error'
  text: string
  ask: string
}

export function EmailEditorScreen(props: EditorInput & { brand: EditorBrand; audience: { label: string; count: number | null }; backHref: string; veraOn: boolean }) {
  return (
    <SpaceEmailImages spaceId={props.spaceId}>
      <EditorInner {...props} />
    </SpaceEmailImages>
  )
}

function EditorInner({ brand, audience, backHref, veraOn, ...input }: EditorInput & { brand: EditorBrand; audience: { label: string; count: number | null }; backHref: string; veraOn: boolean }) {
  const ed = useEmailEditor(input)
  // EMAIL-244: open in the contact panel's popup, Back closes the popup instead of going to Emails.
  const host = useWriterHost()
  const [tab, setTab] = useState<Tab>('checks')
  const [preview, setPreview] = useState(false)
  const [typing, setTyping] = useState<string | null>(null)
  const [slash, setSlash] = useState<{ nid: string; query: string; active: number } | null>(null)
  const [vera, setVera] = useState<VeraState | null>(null)
  const [veraAsk, setVeraAsk] = useState('')
  const [sheet, setSheet] = useState<Sheet>(null)
  const [review, setReview] = useState(false)
  const sheetPanel = useRef<HTMLElement>(null)
  useDialogFocusTrap(sheet !== null, sheetPanel)
  const [photoFor, setPhotoFor] = useState<string | null>(null)
  const [events, setEvents] = useState<EditorEvent[] | null>(null)
  const [eventFor, setEventFor] = useState<string | null>(null)
  const [circles, setCircles] = useState<EditorPick[] | null>(null)
  const [products, setProducts] = useState<EditorPick[] | null>(null)
  const [addQuery, setAddQuery] = useState('')
  const els = useRef(new Map<string, HTMLDivElement>())
  const readOnly = ed.readOnly || preview
  const plain = ed.look === 'plain'
  const picked = ed.blocks.find((b) => b.nid === ed.selected) ?? null
  const words = ed.blocks.map((b) => plainWords(String(b.content?.text ?? ''))).filter(Boolean).join('\n\n')

  const loadEvents = useCallback(async () => {
    if (events) return
    setEvents(await listEditorEvents(input.spaceId))
  }, [events, input.spaceId])
  const loadCircles = useCallback(async () => {
    if (circles) return
    setCircles(await listEditorCircles(input.spaceId))
  }, [circles, input.spaceId])
  const loadProducts = useCallback(async () => {
    if (products) return
    setProducts(await listEditorProducts(input.spaceId))
  }, [products, input.spaceId])

  const askVera = useCallback(
    async (nid: string, ask: string, tone: ParagraphTone | null = null) => {
      const block = ed.blocks.find((b) => b.nid === nid)
      const current = plainWords(String(block?.content?.text ?? ''))
      setVera({ nid, status: 'thinking', text: '', ask })
      const res = await suggestEmailParagraph(input.spaceId, {
        ask: ask || 'Rewrite this paragraph',
        subject: ed.subject,
        current: words,
        previous: tone ? current || vera?.text || null : null,
        tone,
      })
      setVera((v) => (v && v.nid === nid ? ('error' in res ? { ...v, status: 'error' } : { ...v, status: 'done', text: res.data.text }) : v))
    },
    [ed.blocks, ed.subject, input.spaceId, vera?.text, words],
  )

  const applyVera = () => {
    if (!vera || vera.status !== 'done') return
    const block = ed.blocks.find((b) => b.nid === vera.nid)
    if (!block) return
    ed.change(
      { blocks: ed.blocks.map((b) => (b.nid === vera.nid ? { ...b, type: RICH_TYPES.has(b.type) ? b.type : 'text', content: { ...(RICH_TYPES.has(b.type) ? b.content : {}), text: escapeText(vera.text) } } : b)) },
      { toast: { text: "Vera's version is in", act: 'undo' } },
    )
    setVera(null)
    setSheet(null)
  }

  /** Put a chosen block in: replace an empty or slash-only paragraph, else add after the picked block. */
  const choose = (c: AddChoice | 'vera', at: string | null, query = '') => {
    const host = at ? ed.blocks.find((b) => b.nid === at) : null
    const hostEmpty = !!host && RICH_TYPES.has(host.type) && /^\/?\w*$/.test(plainWords(String(host.content?.text ?? '')))
    setSlash(null)
    setSheet(null)
    setAddQuery('')
    if (c === 'vera') {
      const nid = hostEmpty && host ? host.nid : ed.add('text', at, { text: '' })
      if (hostEmpty && host) ed.setBlock(host.nid, { text: '' })
      setTab('vera')
      const found = findChoices(query)
      void askVera(nid, veraLineFor(query, found).replace(/^Ask Vera: /, ''))
      if (window.matchMedia('(max-width: 767px)').matches) setSheet('vera')
      return
    }
    const content = c.type === 'text' || c.type === 'heading' || c.type === 'quote' ? { text: '' } : c.type === 'button' ? { label: 'Have a look', url: '' } : undefined
    const nid = ed.add(c.type, host ? host.nid : ed.selected, content, hostEmpty)
    if (c.type === 'eventCard') {
      setEventFor(nid)
      void loadEvents()
      setTab('design')
      if (window.matchMedia('(max-width: 767px)').matches) setSheet('event')
    } else if (c.type === 'image' || c.type === 'photoHero' || c.type === 'photoGrid') {
      setPhotoFor(nid)
    } else if (c.type === 'circleCard' || c.type === 'productCard') {
      setEventFor(nid)
      void (c.type === 'circleCard' ? loadCircles() : loadProducts())
      setTab('design')
      if (window.matchMedia('(max-width: 767px)').matches) setSheet('block')
    } else if (!RICH_TYPES.has(c.type) && !LINE_TYPES.has(c.type)) {
      setTab('design')
    }
    setTimeout(() => els.current.get(nid)?.focus(), 0)
  }

  const onRichKey = (b: EditorBlock) => (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (slash && slash.nid === b.nid) {
      const n = slashCount(slash.query, veraOn)
      if (e.key === 'ArrowDown') { e.preventDefault(); setSlash({ ...slash, active: (slash.active + 1) % Math.max(1, n) }); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setSlash({ ...slash, active: (slash.active - 1 + n) % Math.max(1, n) }); return }
      if (e.key === 'Escape') { e.preventDefault(); setSlash(null); return }
      if (e.key === 'Enter') {
        e.preventDefault()
        const pick = slashPick(slash.query, slash.active, veraOn)
        if (pick) choose(pick, b.nid, slash.query)
        return
      }
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      const el = e.currentTarget
      const sel = window.getSelection()
      const atEnd = !!sel && sel.rangeCount > 0 && (() => {
        const r = sel.getRangeAt(0).cloneRange()
        r.selectNodeContents(el)
        r.setStart(sel.getRangeAt(0).endContainer, sel.getRangeAt(0).endOffset)
        return r.toString().length === 0
      })()
      if (atEnd) {
        e.preventDefault()
        const nid = ed.add('text', b.nid, { text: '' })
        setTimeout(() => els.current.get(nid)?.focus(), 0)
      }
    }
    if (e.key === 'Backspace' && !plainWords(String(b.content?.text ?? '')) && ed.blocks.length > 1) {
      e.preventDefault()
      const i = ed.blocks.findIndex((x) => x.nid === b.nid)
      ed.change({ blocks: ed.blocks.filter((x) => x.nid !== b.nid) })
      const prev = ed.blocks[i - 1]
      if (prev) setTimeout(() => els.current.get(prev.nid)?.focus(), 0)
    }
  }

  const onWords = (b: EditorBlock) => (content: Record<string, unknown>) => {
    ed.setBlock(b.nid, content, true)
    if (RICH_TYPES.has(b.type)) {
      const w = plainWords(String(content.text ?? ''))
      setSlash(/^\/\w*$/.test(w) ? { nid: b.nid, query: w.slice(1), active: 0 } : null)
    }
  }

  const insertToken = () => {
    document.execCommand('insertHTML', false, '<span class="tok" contenteditable="false" data-tok="contact.first_name">first name</span>&nbsp;')
  }

  const fixCheck = (c: EditorCheck) => {
    if (c.fix === 'subject') document.getElementById('em-subject')?.focus()
    else if (c.fix === 'preview') document.getElementById('em-preview')?.focus()
    else if (c.nid) {
      ed.setSelected(c.nid)
      setTab('design')
      setSheet(window.matchMedia('(max-width: 767px)').matches ? 'block' : null)
    }
  }

  const status = (phone: boolean) => (
    <>
      <Icon name={ed.save === 'offline' ? 'offline' : ed.save === 'saving' ? 'refresh' : ed.save === 'failed' ? 'alert' : 'check'} size="s" tone={ed.save === 'saved' ? 'ok' : ed.save === 'failed' ? 'dng' : undefined} />
      {ed.readOnly ? 'Read only' : saveWords(ed.save, phone)}
    </>
  )

  const envelope = (
    <div className="env">
      <div>
        <span className="l">From</span>
        {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
        {brand.logo ? <img className="av s" src={brand.logo} alt="" /> : <span className="av s em-me">{brand.name.slice(0, 1).toUpperCase()}</span>}
        <span className="g cut">{brand.name}</span>
      </div>
      <div>
        <span className="l">To</span>
        <button className="chip" type="button" onClick={() => !ed.readOnly && !ed.step && setReview(true)}>
          {audience.label}
          {audience.count !== null && <b>{audience.count.toLocaleString('en-US')} {audience.count === 1 ? 'person' : 'people'}</b>}
        </button>
      </div>
      <div>
        <label className="l" htmlFor="em-subject">Subject</label>
        <KitInput id="em-subject" className="g em-envin em-subj" value={ed.subject} placeholder="What is this email about?" readOnly={readOnly} maxLength={300} onChange={(e) => ed.change({ subject: e.target.value }, { typing: 'subject' })} />
      </div>
      {!ed.noPreheader && (
        <div>
          <label className="l" htmlFor="em-preview">Preview line</label>
          <KitInput id="em-preview" className="g em-envin em-prev" value={ed.preheader} placeholder="The line people see after the subject" readOnly={readOnly} maxLength={300} onChange={(e) => ed.change({ preheader: e.target.value }, { typing: 'preheader' })} />
        </div>
      )}
    </div>
  )

  const footer = (
    <div className="mfoot">
      You get this because you are on {brand.name}&apos;s list.
      <br />
      {brand.address ?? '[Your mailing address]'}
      <br />
      <span className="em-u">Unsubscribe</span> &nbsp; <span className="em-u">Email choices</span> &nbsp; <span className="em-u">Privacy</span>
    </div>
  )

  const veraCard = (phone: boolean) =>
    vera && (
      vera.status === 'error' ? (
        <div className="prop f em-perr" role="alert">
          <span className="ic bad"><Icon name="alert" /></span>
          <span className="g">Vera could not write that just now. Your words are unchanged.</span>
          <button className="btn sm" type="button" onClick={() => void askVera(vera.nid, vera.ask)}>Try again</button>
        </div>
      ) : (
        <div className="prop v em-prop" role="status">
          {vera.status === 'thinking' ? (
            <>
              <div className="f em-proph"><span className="orb s think" /><span className="lab">Vera is writing</span></div>
              <div className="v think em-thk"><span className="sk em-w100" /><span className="sk em-w92" /><span className="sk em-w48" /></div>
              <div><button className={phone ? 'btn full' : 'btn sm'} type="button" onClick={() => setVera(null)}>Stop</button></div>
            </>
          ) : (
            <>
              {!phone && <div className="f em-proph"><span className="orb s" /><span className="lab">Vera suggests</span></div>}
              <p className="mp em-propt">{vera.text}</p>
              {phone ? (
                <div className="f em-propb">
                  <button className="btn pa em-g1" type="button" onClick={applyVera}><Icon name="check" />Use this</button>
                  <button className="btn em-g1" type="button" onClick={() => void askVera(vera.nid, vera.ask)}>Try again</button>
                </div>
              ) : (
                <div className="f w em-propb">
                  <button className="btn pa sm" type="button" onClick={applyVera}><Icon name="check" />Use this</button>
                  {(['shorter', 'warmer', 'clearer'] as const).map((t) => (
                    <button key={t} className="btn sm txt" type="button" onClick={() => void askVera(vera.nid, vera.ask, t)}>{TONE_LABEL[t]}</button>
                  ))}
                  <button className="btn sm txt" type="button" onClick={() => void askVera(vera.nid, vera.ask)}>Try again</button>
                </div>
              )}
            </>
          )}
        </div>
      )
    )

  const body = (phone: boolean) => (
    <div className="mb">
      {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
      {!plain && (brand.logo ? <img className="em-wm" src={brand.logo} alt={brand.name} /> : <span className="t1 em-wmt">{brand.name}</span>)}
      {ed.blocks.map((b, i) => {
        const on = !preview && ed.selected === b.nid
        const writing = typing === b.nid
        const wordy = RICH_TYPES.has(b.type) || LINE_TYPES.has(b.type)
        return (
          <div key={b.nid} className="em-blkw">
            <div
              {...lookData(b.style)}
              className={on && !writing ? 'sel em-blk' : 'em-blk'}
              onClick={() => !preview && ed.setSelected(b.nid)}
              onKeyDown={(e) => { if (!wordy && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); ed.setSelected(b.nid) } }}
              role={wordy ? undefined : 'button'}
              tabIndex={wordy ? undefined : 0}
              aria-label={wordy ? undefined : `${blockName(b.type)}, pick to change`}
            >
              <BlockBody
                block={b}
                plain={plain}
                readOnly={readOnly}
                onWords={onWords(b)}
                onFocus={() => { ed.setSelected(b.nid); setTyping(b.nid) }}
                onEnter={() => { const nid = ed.add('text', b.nid, { text: '' }); setTimeout(() => els.current.get(nid)?.focus(), 0) }}
                onKeyDown={onRichKey(b)}
                onPhoto={() => setPhotoFor(b.nid)}
                elRef={(el) => { if (el) els.current.set(b.nid, el); else els.current.delete(b.nid) }}
              />
              {!phone && on && !writing && !readOnly && (
                <BlockTip name={blockName(b.type)} first={i === 0} last={i === ed.blocks.length - 1} onUp={() => ed.move(b.nid, -1)} onDown={() => ed.move(b.nid, 1)} onCopy={() => ed.duplicate(b.nid)} onDelete={() => ed.remove(b.nid)} />
              )}
              {!phone && writing && !readOnly && RICH_TYPES.has(b.type) && (
                <FormatTip onToken={insertToken} onVera={() => { setTab('vera'); setVeraAsk('') }} />
              )}
              {!phone && writing && !readOnly && (
                <button className="ib em-grip" type="button" aria-label="Move this block" onMouseDown={(e) => e.preventDefault()} onClick={() => { setTyping(null); (document.activeElement as HTMLElement | null)?.blur() }}>
                  <Icon name="drag" />
                </button>
              )}
              {phone && on && !writing && <span className="em-ptag">{blockName(b.type)}</span>}
            </div>
            {slash?.nid === b.nid && !phone && <SlashMenu query={slash.query} active={slash.active} veraOn={veraOn} onPick={(c) => choose(c, b.nid, slash.query)} />}
            {vera?.nid === b.nid && !phone && veraCard(false)}
          </div>
        )
      })}
      {!readOnly && ed.blocks.length === 0 && (
        <button type="button" className="sand em-other" onClick={() => choose(ADD_CHOICES[1], null)}><Icon name="plus" />Start writing</button>
      )}
    </div>
  )

  const checks = ed.checks
  const line = checksLine(checks)
  const checkRows = (phone: boolean) => (
    <>
      <div className={line.state === 'pass' ? 'note on' : line.state === 'fix' ? 'note bad' : 'note'}>
        <Icon name={line.state === 'pass' ? 'check' : 'alert'} tone={line.state === 'pass' ? 'ok' : line.state === 'fix' ? 'dng' : 'warn'} />
        <span className="g"><b>{line.lead}</b> {line.rest}</span>
      </div>
      <ul className="rows em-chks">
        {checks.map((c) => (
          <li key={c.key} className={phone ? 'chk em-pchk' : 'chk'}>
            <Icon name={c.state === 'pass' ? 'check' : 'alert'} tone={c.state === 'pass' ? 'ok' : c.state === 'fix' ? 'dng' : 'warn'} />
            <span className="g">
              {c.label}
              {!phone && c.fix && !readOnly && (
                <>
                  <br />
                  <button className="lnk" type="button" onClick={() => fixCheck(c)}>{c.fix === 'alt' ? 'Write one' : c.fix === 'link' ? 'Fix the link' : c.fix === 'subject' ? 'Change the subject' : 'Write one'}</button>
                </>
              )}
            </span>
            {phone && c.fix && !readOnly && <button className="btn sm em-pfix" type="button" onClick={() => { setSheet(null); fixCheck(c) }}>Fix</button>}
          </li>
        ))}
      </ul>
      {!readOnly && !phone && (ed.testSent ? (
        <div className="em-tst"><button className="btn full" type="button" onClick={() => void ed.sendTest()} disabled={ed.testing}>{ed.testing ? 'Sending' : 'Send me a test'}</button></div>
      ) : (
        <div className="sand em-tsand">
          <p className="em-tsp">You have not sent yourself a test yet.</p>
          <button className="lnk em-tsl" type="button" onClick={() => void ed.sendTest()} disabled={ed.testing}>{ed.testing ? 'Sending' : 'Send me a test'}</button>
        </div>
      ))}
      {!readOnly && phone && <div className="em-tst"><button className="btn full" type="button" onClick={() => void ed.sendTest()} disabled={ed.testing}>{ed.testing ? 'Sending' : 'Send me a test'}</button></div>}
    </>
  )

  const design = picked ? (
    <>
    <BlockDesign
      block={picked}
      events={events}
      loadEvents={loadEvents}
      picks={picked.type === 'circleCard' ? circles : products}
      loadPicks={picked.type === 'circleCard' ? loadCircles : loadProducts}
      eventOpen={eventFor === picked.nid}
      setEventOpen={(o) => setEventFor(o ? picked.nid : null)}
      readOnly={readOnly}
      onChange={(content) => ed.setBlock(picked.nid, content)}
      onPhoto={() => setPhotoFor(picked.nid)}
    />
    <BlockLook block={picked} readOnly={readOnly} onStyle={(st) => ed.setStyle(picked.nid, st)} onContent={(content) => ed.setBlock(picked.nid, content)} />
    </>
  ) : (
    <p className="t2">Pick a block in the email to change how it looks, what it links to or which event it shows.</p>
  )

  const veraTarget = picked && (RICH_TYPES.has(picked.type) || LINE_TYPES.has(picked.type)) ? picked : null
  const veraPanel = (phone: boolean) => (
    <>
      <span className={phone ? 't2 em-pvfor' : 't2 em-vfor'}>{veraTarget ? (phone ? 'For the selected text' : 'Working on the selected text') : 'Pick some words in the email first'}</span>
      <div className="f w em-vpills">
        {PARAGRAPH_TONES.map((t) => (
          <button key={t} className="pill" type="button" disabled={!veraTarget || !veraOn} onClick={() => veraTarget && void askVera(veraTarget.nid, `Rewrite this paragraph`, t)}>{TONE_LABEL[t]}</button>
        ))}
      </div>
      {phone && vera && veraCard(true)}
      <label className="v em-vask">
        <span className="lab">Or ask for anything</span>
        {phone ? (
          <span className="in em-pvin">
            <KitInput type="text" value={veraAsk} onChange={(e) => setVeraAsk(e.target.value)} placeholder="Add a line about bringing a friend" />
            <button className="ib em-pvgo" type="button" aria-label="Ask Vera" disabled={!veraTarget || !veraAsk.trim() || !veraOn} onClick={() => veraTarget && void askVera(veraTarget.nid, veraAsk.trim())}><Icon name="send" /></button>
          </span>
        ) : (
          <textarea className="in em-vta" rows={3} value={veraAsk} onChange={(e) => setVeraAsk(e.target.value)} placeholder="Add a line about bringing a friend" />
        )}
      </label>
      {!phone && (
        <div className="f em-vgo">
          <button className="btn pa" type="button" disabled={!veraTarget || !veraAsk.trim() || !veraOn} onClick={() => veraTarget && void askVera(veraTarget.nid, veraAsk.trim())}><Icon name="sparkle" />Ask Vera</button>
        </div>
      )}
      {!phone && <p className="t2 em-vnote">{veraOn ? 'Vera suggests. Nothing in your email changes until you choose Use this, and undo always works.' : 'Vera is not writing here yet.'}</p>}
    </>
  )

  const toast = ed.toast && (
    <div className="toast em-toast" role="status">
      <Icon name="check" />
      <span>{ed.toast.text}</span>
      <button type="button" onClick={() => {
        if (ed.toast?.act === 'undo') ed.undo()
        else if (ed.toast?.act === 'again') void ed.sendTest()
        else ed.setToast(null)
      }}>{ed.toast.act === 'undo' ? 'Undo' : ed.toast.act === 'again' ? 'Send again' : 'OK'}</button>
    </div>
  )

  const lookSeg = (
    <div className="seg" role="group" aria-label="Look">
      <button type="button" aria-pressed={plain} className={plain ? 'on' : undefined} onClick={() => void ed.setLook('plain')} disabled={ed.readOnly}>Plain</button>
      <button type="button" aria-pressed={!plain} className={!plain ? 'on' : undefined} onClick={() => void ed.setLook('theme')} disabled={ed.readOnly}>Theme</button>
    </div>
  )

  const offline = ed.save === 'offline'
  const toCount = audience.count !== null ? audience.count.toLocaleString('en-US') : ''

  return (
    <>
      {/* DESKTOP (D3 / D4) */}
      <main className="g em-ed em-donly">
        <header className="edh">
          {host ? <button className="ib" type="button" aria-label="Close" onClick={host.close}><Icon name="close" /></button> : <Link className="ib" href={backHref} aria-label={ed.step ? 'Back to the sequence' : 'Back to emails'}><Icon name="back" /></Link>}
          <div className="g">
            <h1 className="t1 cut em-edt">{ed.subject.trim() || 'Untitled email'}</h1>
            <span className="t2 f em-saved" role="status">{status(false)}</span>
          </div>
          <button className="ib" type="button" aria-label="Undo" onClick={ed.undo} disabled={!ed.canUndo || ed.readOnly}><Icon name="undo" /></button>
          <button className="ib" type="button" aria-label="Redo" onClick={ed.redo} disabled={!ed.canRedo || ed.readOnly}><Icon name="redo" /></button>
          {!ed.step && lookSeg}
          <button className={preview ? 'btn ink' : 'btn'} type="button" aria-pressed={preview} onClick={() => { setPreview(!preview); ed.setSelected(null); setTyping(null) }}><Icon name="eye" />{preview ? 'Back to writing' : 'Preview'}</button>
          {!ed.readOnly && ed.step && <Link className="btn ink" href={backHref}>Done</Link>}
          {!ed.readOnly && !ed.step && (offline ? <button className="btn" type="button" disabled>Review and send</button> : <button className="btn ink" type="button" onClick={() => setReview(true)}>Review and send</button>)}
        </header>
        <div className="f em-edrow">
          <div className="stage em-stage" onClick={(e) => { if (e.target === e.currentTarget) { ed.setSelected(null); setTyping(null) } }}>
            <article className={plain ? 'mail em-plain' : 'mail'} {...(plain ? {} : paintData(brand.paint))} style={plain ? undefined : paintVars(brand.paint)}>
              {envelope}
              {body(false)}
              {footer}
            </article>
          </div>
          {!preview && (
            <aside className="side" aria-label="Email details">
              <div className="tabs" role="tablist">
                {(['checks', 'design', 'vera'] as const).map((t) => (
                  <button key={t} type="button" role="tab" aria-selected={tab === t} className={tab === t ? 'on' : undefined} onClick={() => setTab(t)}>{t === 'checks' ? 'Checks' : t === 'design' ? 'Design' : 'Vera'}</button>
                ))}
              </div>
              <div className="em-sidep" role="tabpanel">
                {tab === 'checks' ? checkRows(false) : tab === 'design' ? design : veraPanel(false)}
              </div>
            </aside>
          )}
        </div>
        {toast}
      </main>

      {/* PHONE (P3 / P4 / P5) */}
      <main className="ph em-ph em-ponly">
        <header className="bar">
          {host ? <button className="ib t" type="button" aria-label="Close" onClick={host.close}><Icon name="back" /></button> : <Link className="ib t" href={backHref} aria-label="Back"><Icon name="back" /></Link>}
          <div className="g">
            <h1 className="t1 cut em-pedt">{ed.subject.trim() || 'Untitled email'}</h1>
            <span className="t2 cut em-psaved" role="status"><span className="f em-g8">{status(true)}</span></span>
          </div>
          <button className="ib t" type="button" aria-label="Undo" onClick={ed.undo} disabled={!ed.canUndo || ed.readOnly}><Icon name="undo" /></button>
          <button className="ib t" type="button" aria-label={preview ? 'Back to writing' : 'Preview'} aria-pressed={preview} onClick={() => { setPreview(!preview); ed.setSelected(null); setTyping(null) }}><Icon name="eye" /></button>
        </header>
        <div className="body em-pbody2">
          <button type="button" className="env em-penv" onClick={() => !readOnly && setSheet('envelope')}>
            <div><span className="l">To</span><span className="g cut em-b6">{audience.label}</span><span className="t2">{toCount}</span></div>
            <div><span className="l">Subject</span><span className="g cut">{ed.subject || 'Add a subject'}</span></div>
            {!ed.noPreheader && <div><span className="l">Preview</span><span className="g cut">{ed.preheader || 'Add a preview line'}</span></div>}
          </button>
          <article className="mail" {...(plain ? {} : paintData(brand.paint))} style={plain ? undefined : paintVars(brand.paint)}>
            {body(true)}
            {footer}
          </article>
        </div>
        {typing && RICH_TYPES.has(ed.blocks.find((b) => b.nid === typing)?.type ?? '') && !readOnly ? (
          <FormatTip phone onToken={insertToken} onVera={() => { setSheet('vera'); setVeraAsk('') }} onDone={() => { setTyping(null); ed.setSelected(null); (document.activeElement as HTMLElement | null)?.blur() }} />
        ) : picked && !preview && !readOnly ? (
          <div className="bot em-pbot0" role="toolbar" aria-label={`${blockName(picked.type)} block`}>
            <button type="button" className="act" onClick={() => { if (RICH_TYPES.has(picked.type) || LINE_TYPES.has(picked.type)) els.current.get(picked.nid)?.focus(); else setSheet(picked.type === 'eventCard' ? 'event' : 'block') }}><Icon name="pencil" />Edit</button>
            <button type="button" className="act" onClick={() => setSheet('vera')}><Icon name="sparkle" />Vera</button>
            <button type="button" className="act" onClick={() => ed.move(picked.nid, -1)}><Icon name="up" />Up</button>
            <button type="button" className="act" onClick={() => ed.move(picked.nid, 1)}><Icon name="down" />Down</button>
            <button type="button" className="act" onClick={() => ed.duplicate(picked.nid)}><Icon name="copy" />Copy</button>
            <button type="button" className="act" onClick={() => ed.remove(picked.nid)}><Icon name="trash" />Delete</button>
          </div>
        ) : (
          <div className="bot em-pbot">
            <button type="button" className="act em-pact" onClick={() => setSheet('add')} disabled={readOnly}><Icon name="plus" />Add</button>
            {!ed.step && <button type="button" className="act em-pact" onClick={() => setSheet('look')} disabled={ed.readOnly}><Icon name="eye" />Look</button>}
            <button type="button" className="act em-pact em-rel" onClick={() => setSheet('checks')}>
              <Icon name="check" />Checks
              {line.state !== 'pass' && <span className={line.state === 'fix' ? 'em-dot em-dotbad' : 'em-dot'} aria-label={line.state === 'fix' ? 'Something to fix' : 'Something to look at'} />}
            </button>
            <span className="g" />
            {!ed.readOnly && ed.step && <Link className="btn ink" href={backHref}>Done</Link>}
            {!ed.readOnly && !ed.step && (offline ? <button className="btn" type="button" disabled>Review</button> : <button className="btn ink" type="button" onClick={() => setReview(true)}>Review</button>)}
          </div>
        )}
        {toast}
        {sheet && (
          <div className="em-sheet">
            <div className="scrim" onClick={() => setSheet(null)} />
            <section ref={sheetPanel} className="sheet" role="dialog" aria-modal="true" aria-label={SHEET_TITLE[sheet]}>
              <span className="grab" />
              <header className="f sb">
                <h2 className="h2">{sheet === 'block' && picked ? blockName(picked.type) : SHEET_TITLE[sheet]}</h2>
                <button className="ib t" type="button" aria-label="Close" onClick={() => setSheet(null)}><Icon name="close" /></button>
              </header>
              {sheet === 'add' && (
                <div className="v em-addv">
                  <label className="in search em-adds">
                    <Icon name="search" />
                    <KitInput type="search" aria-label="Search blocks, or ask Vera" placeholder="Search blocks, or ask Vera" value={addQuery} onChange={(e) => setAddQuery(e.target.value)} />
                  </label>
                  {addQuery.trim() ? (
                    <>
                      {findChoices(addQuery).length > 0 && (
                        <div className="rows em-addrows">
                          {findChoices(addQuery).map((c) => (
                            <button key={c.type} className="row" type="button" onClick={() => choose(c, ed.selected ?? ed.blocks[ed.blocks.length - 1]?.nid ?? null)}>
                              <span className="ic"><Icon name={choiceGlyph(c.type)} /></span>
                              <span className="g"><span className="t1 em-blk2">{c.label}</span><span className="t2 em-blk2">{c.hint}</span></span>
                            </button>
                          ))}
                        </div>
                      )}
                      {veraOn && (findChoices(addQuery).length > 0 ? (
                        <button type="button" className="vera f em-addvera" onClick={() => choose('vera', ed.selected ?? ed.blocks[ed.blocks.length - 1]?.nid ?? null, addQuery)}>
                          <span className="orb" />
                          <span className="g"><span className="t1 em-blk2">{veraLineFor(addQuery, findChoices(addQuery))}</span><span className="t2">Drafts the next paragraph</span></span>
                        </button>
                      ) : (
                        <div className="vera v em-addno">
                          <div className="f"><span className="orb" /><span className="g"><span className="t1 em-blk2">No block by that name</span><span className="t2">Vera can write it for you</span></span></div>
                          <button className="btn pa full" type="button" onClick={() => choose('vera', ed.selected ?? ed.blocks[ed.blocks.length - 1]?.nid ?? null, addQuery)}>{veraLineFor(addQuery, [])}</button>
                        </div>
                      ))}
                    </>
                  ) : (
                    ADD_GROUPS.map((g) => (
                      <div key={g} className="v em-addg">
                        <h3 className="lab">{g}</h3>
                        <div className="em-add3">
                          {ADD_CHOICES.filter((c) => c.group === g).map((c) => (
                            <button key={c.type} type="button" className="sand v em-addt" onClick={() => choose(c, ed.selected ?? ed.blocks[ed.blocks.length - 1]?.nid ?? null)}><Icon name={choiceGlyph(c.type)} />{c.label}</button>
                          ))}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
              {sheet === 'look' && (
                <>
                  <div className="em-look2">
                    <button type="button" className={plain ? 'radio on em-lookb' : 'radio em-lookb'} aria-pressed={plain} onClick={() => void ed.setLook('plain')}>
                      <span className="em-lkp"><span className="em-lk1" /><span className="em-lk2" /><span className="em-lk3" /><span className="em-lk4" /></span>
                      <span><span className="t1 em-blk2">Plain</span><span className="t2">Reads like a personal note</span></span>
                    </button>
                    <button type="button" className={!plain ? 'radio on em-lookb' : 'radio em-lookb'} aria-pressed={!plain} onClick={() => void ed.setLook('theme')}>
                      <span className="em-lkt"><span className="em-lt1" /><span className="em-lt2" /><span className="em-lt3" /></span>
                      <span><span className="t1 em-blk2">Theme</span><span className="t2">Adds your logo and colors</span></span>
                    </button>
                  </div>
                  <p className="t2 em-looknote">Same words either way. Switch as often as you like.</p>
                </>
              )}
              {sheet === 'checks' && <div className="em-chkp">{checkRows(true)}</div>}
              {sheet === 'vera' && <div className="v em-pvera2">{veraPanel(true)}</div>}
              {sheet === 'envelope' && (
                <div className="v em-envs">
                  <label className="v em-g12"><span className="lab">Subject</span><KitInput className="in" value={ed.subject} onChange={(e) => ed.change({ subject: e.target.value }, { typing: 'subject' })} /></label>
                  {!ed.noPreheader && <label className="v em-g12"><span className="lab">Preview line</span><KitInput className="in" value={ed.preheader} onChange={(e) => ed.change({ preheader: e.target.value }, { typing: 'preheader' })} /></label>}
                  {!ed.step && <button className="btn full" type="button" onClick={() => { setSheet(null); setReview(true) }}>Change who gets it</button>}
                </div>
              )}
              {sheet === 'event' && picked && (
                <EventPicker
                  events={events}
                  load={loadEvents}
                  current={eventId(picked)}
                  onPick={(ev) => { ed.setBlock(picked.nid, eventContent(picked, ev)); setSheet(null) }}
                  phone
                />
              )}
              {sheet === 'block' && picked && <div className="v em-envs">{design}</div>}
              <div className="em-gap" />
            </section>
          </div>
        )}
      </main>

      {review && !ed.readOnly && !ed.step && (
        <EmailReviewPanel
          ed={ed}
          spaceId={input.spaceId}
          slug={input.slug}
          id={input.id}
          brand={brand}
          onClose={() => setReview(false)}
          onFix={fixCheck}
          onPreview={() => { setReview(false); setSheet(null); setPreview(true); ed.setSelected(null); setTyping(null) }}
        />
      )}

      {photoFor && (
        <LoomImagePopup
          open
          currentUrl={ed.blocks.find((b) => b.nid === photoFor)?.type === 'photoGrid' ? '' : safeImageUrl(ed.blocks.find((b) => b.nid === photoFor)?.content?.[photoKey(ed.blocks.find((b) => b.nid === photoFor))])}
          currentAlt={String(ed.blocks.find((b) => b.nid === photoFor)?.content?.alt ?? '')}
          onClose={() => setPhotoFor(null)}
          onSelect={(url, alt) => {
            const b = ed.blocks.find((x) => x.nid === photoFor)
            // A Gallery adds the photo to its row; every other block swaps its one photo.
            if (b?.type === 'photoGrid') ed.setBlock(b.nid, { ...b.content, images: [...galleryPhotos(b), url].slice(0, 12), ...(alt && !String(b.content?.alt ?? '').trim() ? { alt } : {}) })
            else if (b) ed.setBlock(b.nid, { ...b.content, [photoKey(b)]: url, alt })
            setPhotoFor(null)
          }}
        />
      )}
    </>
  )
}

const SHEET_TITLE: Record<Exclude<Sheet, null>, string> = {
  add: 'Add a block',
  look: 'Look',
  checks: 'Checks',
  vera: 'Vera',
  envelope: 'Subject and preview',
  event: 'Which event?',
  block: 'Block',
}

function photoKey(b: EditorBlock | undefined): string {
  return b?.type === 'image' ? 'src' : 'image'
}

function eventId(b: EditorBlock): string | null {
  const ref = b.content?.event as { id?: unknown } | undefined
  return typeof ref?.id === 'string' ? ref.id : null
}

function eventContent(b: EditorBlock, ev: EditorEvent): Record<string, unknown> {
  return { ...b.content, event: { id: ev.id }, title: ev.title, when: ev.when, where: ev.where, image: ev.image, url: ev.url, ctaLabel: String(b.content?.ctaLabel ?? '') || 'Save my seat' }
}

/** "Which event": the Space's next events as the canvas's radio rows (P4b), or a list under the field (D4). */
function EventPicker({ events, load, current, onPick, phone = false }: { events: EditorEvent[] | null; load: () => Promise<void> | void; current: string | null; onPick: (ev: EditorEvent) => void; phone?: boolean }) {
  const [choice, setChoice] = useState<string | null>(current)
  useEffect(() => {
    if (events === null) void load()
  }, [events, load])
  if (events === null) {
    return <div className="v em-evp"><span className="sk em-w100" /><span className="sk em-w92" /></div>
  }
  if (events.length === 0) return <p className="t2 em-evp">No upcoming events on your calendar yet. Add one, then pick it here.</p>
  return (
    <div className="v em-evp">
      {events.map((ev) => (
        <label key={ev.id} className={choice === ev.id ? 'radio on em-evr' : 'radio em-evr'}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
          {ev.image ? <img className="em-evth" src={ev.image} alt="" /> : <span className="ic"><Icon name="calendar" /></span>}
          <span className="g"><span className="t1 em-blk2">{ev.title}</span><span className="t2">{ev.when}</span></span>
          <KitInput type="radio" name="em-event" checked={choice === ev.id} onChange={() => { setChoice(ev.id); if (!phone) onPick(ev) }} />
        </label>
      ))}
      <p className="t2">If the event changes, this card changes with it, right up to the send.</p>
      {phone && <button className="btn ink lg full" type="button" disabled={!choice} onClick={() => { const ev = events.find((e) => e.id === choice); if (ev) onPick(ev) }}>Add this event</button>}
    </div>
  )
}

/** "Which Circle" / "Which product": the Space's own, as the Event picker's radio rows (EMAIL-238). */
function CardPicker({ items, load, current, name, empty, onPick }: { items: EditorPick[] | null; load: () => Promise<void> | void; current: string | null; name: string; empty: string; onPick: (p: EditorPick) => void }) {
  useEffect(() => {
    if (items === null) void load()
  }, [items, load])
  if (items === null) return <div className="v em-evp"><span className="sk em-w100" /><span className="sk em-w92" /></div>
  if (items.length === 0) return <p className="t2 em-evp">{empty}</p>
  return (
    <div className="v em-evp">
      {items.map((p) => (
        <label key={p.id} className={current === p.id ? 'radio on em-evr' : 'radio em-evr'}>
          {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
          {p.image ? <img className="em-evth" src={p.image} alt="" /> : <span className="ic"><Icon name={name === 'circle' ? 'people' : 'bag'} /></span>}
          <span className="g"><span className="t1 em-blk2">{p.title}</span>{p.line && <span className="t2 cut">{p.line}</span>}</span>
          <KitInput type="radio" name={`em-${name}`} checked={current === p.id} onChange={() => onPick(p)} />
        </label>
      ))}
    </div>
  )
}

const SHOW: { key: string; label: string }[] = [
  { key: 'showImage', label: 'Photo' },
  { key: 'showWhen', label: 'Date and time' },
  { key: 'showWhere', label: 'Place' },
  { key: 'buttonOn', label: 'Button' },
]

/** The Design tab for the picked block (D4): the Event card's own settings, else the block's own fields. */
function BlockDesign({ block, events, loadEvents, picks, loadPicks, eventOpen, setEventOpen, readOnly, onChange, onPhoto }: { block: EditorBlock; events: EditorEvent[] | null; loadEvents: () => void; picks: EditorPick[] | null; loadPicks: () => void; eventOpen: boolean; setEventOpen: (o: boolean) => void; readOnly: boolean; onChange: (c: Record<string, unknown>) => void; onPhoto: () => void }) {
  const c = block.content ?? {}
  const set = (k: string, v: unknown) => onChange({ ...c, [k]: v })
  if (block.type === 'circleCard' || block.type === 'productCard') {
    const circle = block.type === 'circleCard'
    const refKey = circle ? 'circle' : 'product'
    const ref = c[refKey] as { id?: unknown } | undefined
    return (
      <div className="v em-des">
        <div className="v em-g12">
          <span className="lab">{circle ? 'Which Circle' : 'Which product'}</span>
          <button className="in em-inbtn" type="button" disabled={readOnly} aria-expanded={eventOpen} onClick={() => { setEventOpen(!eventOpen); loadPicks() }}>
            <span className="g cut">{String(c.title ?? '') || (circle ? 'Pick a Circle' : 'Pick a product')}</span>
            <Icon name="chevdown" />
          </button>
          {eventOpen && (
            <CardPicker
              items={picks}
              load={loadPicks}
              name={refKey}
              current={typeof ref?.id === 'string' ? ref.id : null}
              empty={circle ? 'No open Circles in this Space yet. Start one, then pick it here.' : 'No products on sale in this Space yet. Add one in your Shop, then pick it here.'}
              onPick={(p) => { onChange({ ...c, [refKey]: { id: p.id }, title: p.title, [circle ? 'blurb' : 'price']: p.line, image: p.image, url: p.url }); setEventOpen(false) }}
            />
          )}
        </div>
        <label className="v em-g12">
          <span className="lab">Words on the button</span>
          <KitInput className="in" type="text" value={String(c.ctaLabel ?? '')} placeholder={circle ? 'Join the circle' : 'Have a look'} readOnly={readOnly} onChange={(e) => set('ctaLabel', e.target.value)} />
        </label>
        <p className="t2">{circle ? 'The card shows the Circle as it is when the email goes out.' : 'The card shows the product, its price and its photo as they are when the email goes out.'}</p>
      </div>
    )
  }
  if (block.type === 'photoGrid') {
    const imgs = galleryPhotos(block)
    const put = (next: string[]) => onChange({ ...c, images: next })
    const shift = (i: number, by: -1 | 1) => {
      const next = [...imgs]
      const j = i + by
      if (j < 0 || j >= next.length) return
      ;[next[i], next[j]] = [next[j], next[i]]
      put(next)
    }
    return (
      <div className="v em-des">
        <div className="v em-g12">
          <span className="lab">Photos</span>
          {imgs.length > 0 && (
            <ul className="em-galed">
              {imgs.map((src, i) => (
                <li key={`${src}-${i}`} className="em-galit">
                  {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
                  <img src={safeImageUrl(src)} alt="" />
                  <span className="f em-galbar">
                    <button className="ib t" type="button" aria-label={`Move photo ${i + 1} earlier`} disabled={readOnly || i === 0} onClick={() => shift(i, -1)}><Icon name="back" /></button>
                    <button className="ib t" type="button" aria-label={`Move photo ${i + 1} later`} disabled={readOnly || i === imgs.length - 1} onClick={() => shift(i, 1)}><Icon name="chevright" /></button>
                    <button className="ib t" type="button" aria-label={`Take out photo ${i + 1}`} disabled={readOnly} onClick={() => put(imgs.filter((_, k) => k !== i))}><Icon name="trash" /></button>
                  </span>
                </li>
              ))}
            </ul>
          )}
          <button className="btn" type="button" disabled={readOnly || imgs.length >= 12} onClick={onPhoto}><Icon name="plus" />{imgs.length ? 'Add another photo' : 'Add photos'}</button>
        </div>
        {fieldsForBlock(block.type).filter((f) => editable(block.type, f)).map((f) => (
          <FieldRow key={f.key} field={f} value={c[f.key]} readOnly={readOnly} onChange={(v) => set(f.key, v)} />
        ))}
      </div>
    )
  }
  if (block.type === 'eventCard')
    return (
      <div className="v em-des">
        <div className="v em-g12">
          <span className="lab">Which event</span>
          <button className="in em-inbtn" type="button" disabled={readOnly} aria-expanded={eventOpen} onClick={() => { setEventOpen(!eventOpen); loadEvents() }}>
            <span className="g cut">{String(c.title ?? '') || 'Pick an event'}</span>
            <Icon name="chevdown" />
          </button>
          {eventOpen && <EventPicker events={events} load={loadEvents} current={eventId(block)} onPick={(ev) => { onChange(eventContent(block, ev)); setEventOpen(false) }} />}
        </div>
        <div>
          <span className="lab">Show</span>
          <div className="rows em-shows">
            {SHOW.map((s) => (
              <div key={s.key} className="f em-show">
                <span className="g em-showl">{s.label}</span>
                <button className={c[s.key] === false ? 'sw' : 'sw on'} type="button" role="switch" aria-checked={c[s.key] !== false} aria-label={s.label} disabled={readOnly} onClick={() => set(s.key, c[s.key] === false)} />
              </div>
            ))}
          </div>
        </div>
        <label className="v em-g12">
          <span className="lab">Words on the button</span>
          <KitInput className="in" type="text" value={String(c.ctaLabel ?? '')} placeholder="Save my seat" readOnly={readOnly} onChange={(e) => set('ctaLabel', e.target.value)} />
        </label>
        <p className="t2">If the event changes on your calendar, this card changes with it, right up to the send.</p>
      </div>
    )
  const fields = fieldsForBlock(block.type).filter((f) => editable(block.type, f))
  return (
    <div className="v em-des">
      {(block.type === 'image' || block.type === 'photoHero' || block.type === 'callout') && (
        <button className="btn" type="button" disabled={readOnly} onClick={onPhoto}><Icon name="image" />{safeImageUrl(c[photoKey(block)]) ? 'Change the photo' : 'Choose a photo'}</button>
      )}
      {fields.map((f) => (
        <FieldRow key={f.key} field={f} value={c[f.key]} readOnly={readOnly} onChange={(v) => set(f.key, v)} />
      ))}
      {fields.length === 0 && block.type !== 'image' && <p className="t2">This block is written right on the email.</p>}
    </div>
  )
}

/** The fields the Design tab can edit: plain words, links, switches and choices. Rich words stay on the email. */
function editable(type: string, f: FieldDef): boolean {
  if ((type === 'image' || type === 'photoHero' || type === 'callout') && (f.key === 'src' || f.key === 'image')) return false
  // EMAIL-243: mail apps cannot crop to a shape, so the shape is set with Edit and crop in Style instead.
  if (type === 'image' && f.key === 'aspect') return false
  if ((RICH_TYPES.has(type) || LINE_TYPES.has(type)) && f.key === 'text') return false
  return ['text', 'textarea', 'url', 'toggle', 'segmented', 'align'].includes(f.type)
}

const ALIGN = [{ value: 'start', label: 'Left' }, { value: 'center', label: 'Center' }, { value: 'end', label: 'Right' }]

function FieldRow({ field, value, readOnly, onChange }: { field: FieldDef; value: unknown; readOnly: boolean; onChange: (v: unknown) => void }) {
  const label = field.key === 'alt' ? 'Photo description' : field.key === 'url' ? 'Where it goes' : field.key === 'label' ? 'Words on the button' : field.label
  if (field.type === 'toggle') {
    const on = value === undefined ? field.default !== false : value === true
    return (
      <div className="f em-show">
        <span className="g em-showl">{label}</span>
        <button className={on ? 'sw on' : 'sw'} type="button" role="switch" aria-checked={on} aria-label={label} disabled={readOnly} onClick={() => onChange(!on)} />
      </div>
    )
  }
  if (field.type === 'segmented' || field.type === 'align') {
    const options = field.type === 'align' ? ALIGN : (field.options ?? []).map((o) => ({ value: o.value, label: o.label }))
    const cur = typeof value === 'string' ? value : (field.defaultValue ?? options[0]?.value)
    return (
      <div className="v em-g12">
        <span className="lab">{label}</span>
        <div className="seg" role="group" aria-label={label}>
          {options.map((o) => (
            <button key={o.value} type="button" aria-pressed={cur === o.value} className={cur === o.value ? 'on' : undefined} disabled={readOnly} onClick={() => onChange(o.value)}>{o.label}</button>
          ))}
        </div>
      </div>
    )
  }
  const v = typeof value === 'string' ? (field.type === 'textarea' ? plainWords(value) : value) : ''
  return (
    <label className="v em-g12">
      <span className="lab">{label}</span>
      {field.type === 'textarea' ? (
        <textarea className="in em-vta" rows={3} value={v} placeholder={field.placeholder} readOnly={readOnly} onChange={(e) => onChange(escapeText(e.target.value).replace(/\n/g, '<br>'))} />
      ) : (
        <KitInput className="in" type={field.type === 'url' ? 'url' : 'text'} value={v} placeholder={field.placeholder} readOnly={readOnly} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  )
}

export type { EmailEditor }
