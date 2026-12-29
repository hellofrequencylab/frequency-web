'use client'

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from 'react'
import { safeImageUrl } from '@/lib/entity-blocks/block-content'
import {
  LINE_TYPES,
  RICH_TYPES,
  blockName,
  findChoices,
  galleryPhotos,
  htmlForEditing,
  htmlForSaving,
  plainWords,
  veraLineFor,
  type AddChoice,
  type EditorBlock,
} from '@/lib/spaces/email-editor-core'
import { Icon, type EmailIconName } from './icons'
import { KitInput } from './kit-field'

// THE EMAIL'S BLOCKS, AS THEY READ IN THE EMAIL (EMAIL-192, canvas D3 `.mb`, D4 `.sel` + `.tip`, P3). Words are
// written right on the email; a picked block wears the canvas's dark outline and its toolbar. Class names are the
// canvas's. The server sanitises everything on save, so what is typed here is never trusted as stored.

const str = (b: EditorBlock, k: string): string => (typeof b.content?.[k] === 'string' ? (b.content[k] as string) : '')

/** A rich paragraph written in place. Uncontrolled: the browser owns the caret, and a new `html` from outside
 *  (undo, Vera's version) replaces the words only when it differs from what was last typed. */
export function RichText({
  html,
  onChange,
  onKeyDown,
  onFocus,
  label,
  placeholder,
  readOnly,
  elRef,
}: {
  html: string
  onChange: (html: string) => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  onFocus?: () => void
  label: string
  placeholder: string
  readOnly: boolean
  elRef?: (el: HTMLDivElement | null) => void
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  const last = useRef<string | null>(null)
  useEffect(() => {
    const el = ref.current
    if (!el || last.current === html) return
    el.innerHTML = htmlForEditing(html)
    last.current = html
  }, [html])
  return (
    <div
      ref={(el) => {
        ref.current = el
        elRef?.(el)
      }}
      className="mp em-rich"
      role="textbox"
      aria-multiline="true"
      aria-label={label}
      data-placeholder={placeholder}
      contentEditable={!readOnly}
      suppressContentEditableWarning
      onFocus={onFocus}
      onKeyDown={onKeyDown}
      onInput={(e) => {
        const next = htmlForSaving((e.currentTarget as HTMLDivElement).innerHTML)
        last.current = next
        onChange(next)
      }}
    />
  )
}

/** A one-line heading written in place (plain words, no formatting). */
function LineText({ text, onChange, onFocus, onEnter, readOnly }: { text: string; onChange: (t: string) => void; onFocus: () => void; onEnter: () => void; readOnly: boolean }) {
  const ref = useRef<HTMLHeadingElement | null>(null)
  const last = useRef<string | null>(null)
  useEffect(() => {
    if (!ref.current || last.current === text) return
    ref.current.textContent = text
    last.current = text
  }, [text])
  return (
    <h2
      ref={ref}
      className="mh em-rich"
      role="textbox"
      aria-label="Heading"
      data-placeholder="A heading"
      contentEditable={!readOnly}
      suppressContentEditableWarning
      onFocus={onFocus}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          e.preventDefault()
          onEnter()
        }
      }}
      onInput={(e) => {
        const t = (e.currentTarget.textContent ?? '').replace(/\s+/g, ' ')
        last.current = t
        onChange(t)
      }}
    />
  )
}

/** The data card the canvas draws for an event, a Circle, a product or a banner (`.ev` + `.evb`). */
function Card({ img, alt, title, lines, cta, plain }: { img: string; alt: string; title: string; lines: string[]; cta: string | null; plain: boolean }) {
  return (
    <div className="ev">
      {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
      {img && <img className="em-evimg" src={img} alt={alt} />}
      <div className="evb">
        <span className="g">
          <span className="t1 em-evt">{title || 'Pick one in Design'}</span>
          {lines.filter(Boolean).map((l) => (
            <span key={l} className="t2 em-evl">{l}</span>
          ))}
        </span>
        {cta && <span className={plain ? 'em-plink' : 'mbtn em-evbtn'}>{cta}</span>}
      </div>
    </div>
  )
}

/** One block drawn as it reads in the email. Rich and heading blocks are written in place. */
export function BlockBody({
  block,
  plain,
  readOnly,
  onWords,
  onFocus,
  onEnter,
  onKeyDown,
  onPhoto,
  elRef,
}: {
  block: EditorBlock
  plain: boolean
  readOnly: boolean
  onWords: (content: Record<string, unknown>) => void
  onFocus: () => void
  onEnter: () => void
  onKeyDown?: (e: ReactKeyboardEvent<HTMLDivElement>) => void
  onPhoto: () => void
  elRef?: (el: HTMLDivElement | null) => void
}) {
  const t = block.type
  if (RICH_TYPES.has(t))
    return (
      <RichText
        html={str(block, 'text')}
        label={blockName(t)}
        placeholder="Write here, or type / to add a block"
        readOnly={readOnly}
        onFocus={onFocus}
        onKeyDown={onKeyDown}
        onChange={(text) => onWords({ ...block.content, text })}
        elRef={elRef}
      />
    )
  if (LINE_TYPES.has(t)) return <LineText text={str(block, 'text')} readOnly={readOnly} onFocus={onFocus} onEnter={onEnter} onChange={(text) => onWords({ ...block.content, text })} />
  if (t === 'quote')
    return (
      <blockquote className="em-quote">
        <RichText html={str(block, 'text')} label="Quote" placeholder="The words you want to quote" readOnly={readOnly} onFocus={onFocus} onChange={(text) => onWords({ ...block.content, text })} />
        {str(block, 'by') && <span className="t2">{str(block, 'by')}</span>}
      </blockquote>
    )
  if (t === 'button') {
    const label = str(block, 'label') || 'Button words'
    return <div className={`em-btnrow em-al-${str(block, 'align') || 'start'}`}><span className={plain ? 'em-plink' : 'mbtn'}>{label}</span></div>
  }
  if (t === 'divider') return <hr className="em-hr" />
  if (t === 'image') {
    const src = safeImageUrl(block.content?.src)
    return src ? (
      // eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries
      <img className="em-mimg" src={src} alt={str(block, 'alt')} />
    ) : (
      <button type="button" className="sand em-ph-empty" onClick={onPhoto} disabled={readOnly}>
        <Icon name="image" />
        Choose a photo
      </button>
    )
  }
  if (t === 'photoGrid') {
    const imgs = galleryPhotos(block)
    return imgs.length ? (
      <div className={block.content?.columns === '2' ? 'em-gal em-gal2' : 'em-gal'}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the email preview draws the same img tags the sent email carries */}
        {imgs.slice(0, 12).map((src, i) => <img key={`${src}-${i}`} src={safeImageUrl(src)} alt={str(block, 'alt')} />)}
      </div>
    ) : (
      <button type="button" className="sand em-ph-empty" onClick={onPhoto} disabled={readOnly}>
        <Icon name="image" />
        Add photos
      </button>
    )
  }
  if (t === 'eventCard') {
    const at = [block.content?.showWhen === false ? '' : str(block, 'when'), block.content?.showWhere === false ? '' : str(block, 'where')].filter(Boolean).join('. ')
    return (
      <Card
        plain={plain}
        img={block.content?.showImage === false ? '' : safeImageUrl(block.content?.image)}
        alt=""
        title={str(block, 'title')}
        lines={[at]}
        cta={block.content?.buttonOn === false ? null : str(block, 'ctaLabel') || 'RSVP'}
      />
    )
  }
  if (t === 'circleCard') return <Card plain={plain} img={safeImageUrl(block.content?.image)} alt="" title={str(block, 'title')} lines={[str(block, 'blurb')]} cta={str(block, 'ctaLabel') || 'Join the circle'} />
  if (t === 'productCard') return <Card plain={plain} img={safeImageUrl(block.content?.image)} alt="" title={str(block, 'title')} lines={[str(block, 'price')]} cta={str(block, 'ctaLabel') || 'Have a look'} />
  if (t === 'photoHero') return <Card plain={plain} img={safeImageUrl(block.content?.image)} alt={str(block, 'alt')} title={str(block, 'title')} lines={[str(block, 'subtitle')]} cta={null} />
  if (t === 'callout') return <Card plain={plain} img={safeImageUrl(block.content?.image)} alt="" title={str(block, 'title')} lines={[plainWords(str(block, 'body'))]} cta={block.content?.buttonOn === false ? null : str(block, 'buttonLabel') || null} />
  return (
    <div className="sand em-other">
      <Icon name="doc" />
      <span className="g">
        <span className="t1">{blockName(t)}</span>
        <span className="t2">{plainWords(str(block, 'text') || str(block, 'title') || str(block, 'body')) || 'Change it in Design'}</span>
      </span>
    </div>
  )
}

/** The block toolbar over a picked block (D4 `.tip`). */
export function BlockTip({ name, onUp, onDown, onCopy, onDelete, first, last }: { name: string; onUp: () => void; onDown: () => void; onCopy: () => void; onDelete: () => void; first: boolean; last: boolean }) {
  return (
    <div className="tip em-btip" role="toolbar" aria-label={name}>
      <span className="em-tipname">{name}</span>
      <s />
      <button type="button" aria-label="Move up" onClick={onUp} disabled={first}><Icon name="up" /></button>
      <button type="button" aria-label="Move down" onClick={onDown} disabled={last}><Icon name="down" /></button>
      <button type="button" aria-label="Duplicate" onClick={onCopy}><Icon name="copy" /></button>
      <button type="button" aria-label="Delete" onClick={onDelete}><Icon name="trash" /></button>
    </div>
  )
}

/** The format bar over words being written (D4 `.tip` Format): bold, italic, link, the first-name chip and Vera. */
export function FormatTip({ onVera, onToken, phone = false, onDone }: { onVera: () => void; onToken: () => void; phone?: boolean; onDone?: () => void }) {
  const [linking, setLinking] = useState(false)
  const [href, setHref] = useState('https://')
  const range = useRef<Range | null>(null)
  const keep = () => {
    const sel = window.getSelection()
    range.current = sel && sel.rangeCount ? sel.getRangeAt(0).cloneRange() : null
  }
  const putBack = () => {
    const sel = window.getSelection()
    if (sel && range.current) {
      sel.removeAllRanges()
      sel.addRange(range.current)
    }
  }
  const cmd = (name: 'bold' | 'italic') => document.execCommand(name)
  const link = () => {
    putBack()
    const url = href.trim()
    if (/^(https?:\/\/[^\s]+\.[^\s]+|mailto:[^\s]+)$/i.test(url)) document.execCommand('createLink', false, url)
    setLinking(false)
  }
  const glyph = (n: EmailIconName) => <Icon name={n} />
  if (linking)
    return (
      <div className={phone ? 'f em-pfmt' : 'tip em-ftip'} role="toolbar" aria-label="Link">
        <KitInput className="em-linkin" type="url" aria-label="Link address" value={href} autoFocus onChange={(e) => setHref(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); link() } if (e.key === 'Escape') setLinking(false) }} />
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={link}>Add link</button>
      </div>
    )
  if (phone)
    return (
      <div className="f em-pfmt" role="toolbar" aria-label="Format">
        <button className="ib t" type="button" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('bold')}>{glyph('bold')}</button>
        <button className="ib t" type="button" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('italic')}>{glyph('italic')}</button>
        <button className="ib t" type="button" aria-label="Link" onMouseDown={(e) => { e.preventDefault(); keep() }} onClick={() => setLinking(true)}>{glyph('link')}</button>
        <button className="btn txt em-pfbtn" type="button" onMouseDown={(e) => e.preventDefault()} onClick={onToken}>+ Name</button>
        <button className="btn txt em-pfbtn" type="button" onMouseDown={(e) => e.preventDefault()} onClick={onVera}>{glyph('sparkle')}Vera</button>
        <span className="g" />
        <button className="btn ink em-pfdone" type="button" onClick={onDone}>Done</button>
      </div>
    )
  return (
    <div className="tip em-ftip" role="toolbar" aria-label="Format">
      <button type="button" aria-label="Bold" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('bold')}>{glyph('bold')}</button>
      <button type="button" aria-label="Italic" onMouseDown={(e) => e.preventDefault()} onClick={() => cmd('italic')}>{glyph('italic')}</button>
      <button type="button" aria-label="Link" onMouseDown={(e) => { e.preventDefault(); keep() }} onClick={() => setLinking(true)}>{glyph('link')}</button>
      <s />
      <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onToken}>First name</button>
      <s />
      <button type="button" className="on" onMouseDown={(e) => e.preventDefault()} onClick={onVera}>{glyph('sparkle')}Ask Vera</button>
    </div>
  )
}

/** The / menu under a slash (D3 `.menu[role=listbox]`). Arrows move, Enter adds, Esc closes. */
export function SlashMenu({ query, active, onPick, veraOn }: { query: string; active: number; onPick: (c: AddChoice | 'vera') => void; veraOn: boolean }) {
  const found = findChoices(query).slice(0, 4)
  const items: (AddChoice | 'vera')[] = [...found, ...(veraOn ? (['vera'] as const) : [])]
  return (
    <div className="menu em-slash" role="listbox" aria-label="Add to this email">
      {items.map((c, i) => (
        <button key={c === 'vera' ? 'vera' : c.type} type="button" role="option" aria-selected={i === active} className={i === active ? 'on em-sopt' : 'em-sopt'} onMouseDown={(e) => e.preventDefault()} onClick={() => onPick(c)}>
          <span className="ic em-sic"><Icon name={c === 'vera' ? 'sparkle' : choiceGlyph(c.type)} /></span>
          <span>
            <span className="t1 em-blk2">{c === 'vera' ? veraLineFor(query, found) : c.label}</span>
            <span className="t2">{c === 'vera' ? 'Drafts the next paragraph' : c.hint}</span>
          </span>
        </button>
      ))}
      {items.length === 0 && <p className="t2 em-snone">No block by that name</p>}
      <div className="t2 em-shelp">Arrows to move, Enter to add, Esc to close</div>
    </div>
  )
}

/** How many rows the / menu shows for a query (for the arrow keys). */
export function slashCount(query: string, veraOn: boolean): number {
  return Math.min(4, findChoices(query).length) + (veraOn ? 1 : 0)
}

/** The row the arrows land on, as a choice. */
export function slashPick(query: string, i: number, veraOn: boolean): AddChoice | 'vera' | null {
  const found = findChoices(query).slice(0, 4)
  if (i < found.length) return found[i]
  return veraOn && i === found.length ? 'vera' : null
}

export function choiceGlyph(type: string): EmailIconName {
  switch (type) {
    case 'heading':
      return 'text'
    case 'text':
      return 'list'
    case 'quote':
      return 'chat'
    case 'image':
    case 'photoHero':
    case 'photoGrid':
      return 'image'
    case 'eventCard':
      return 'calendar'
    case 'circleCard':
      return 'people'
    case 'productCard':
      return 'bag'
    case 'button':
      return 'pin'
    case 'divider':
      return 'drag'
    default:
      return 'doc'
  }
}
