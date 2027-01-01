'use client'

import { Input } from '@/components/ui/field'
import { Select } from '@/components/ui/select'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronLeft } from 'lucide-react'
import { FieldForm, type FieldsSchema, type PushRequest } from '@/components/page-editor/mobile/field-form'
import type { Config, ContentItem, Data, Metadata } from '@/lib/page-editor/types'
import { isServiceListed, type SpaceOffering } from '@/lib/spaces/profile-data'
import { hasShopProducts, ShopSource } from './shop-source'
import { normalizeWebsiteFields } from '@/lib/sites/website-fields'
import { useWebsiteFeatureSource } from './feature-source-context'
import { FQ_EDITOR, k, on } from './skin'
import { sectionDeviceLayout, sectionLayoutPreset, SECTION_SPACING_STEPS, snapSectionSpacing } from '@/lib/sites/editor/layout'
import { SECTION_TONE_LABELS, cleanSectionAnchor, resolveWebsiteChrome, validWebsiteChrome, type WebsiteChrome, type Device, type SectionDisplay, type SectionTone, type SectionWidth } from '@/lib/sites/editor/state'
import { slugify } from '@/lib/utils'
import { bindSlots, keepSlotTokens, readSlots } from '@/lib/spaces/content-slots'
import { inspectorTarget, type FieldFocus } from '@/lib/sites/editor/field-sync'
import { breakpointSourceLabel, resetSectionField, sectionFieldSource, type BreakpointField } from '@/lib/sites/editor/breakpoint-source'
import { elementBox, setElementBox, setElementPin, type ElementBoxField } from '@/lib/sites/editor/element-position'
import { PIN_ANCHORS, type PinAnchor } from '@/lib/sites/element-pins'

// THE FREQUENCY DESIGN AND ADVANCED TABS (design_handoff/frequency/templates/admin/editor/editor.js renderInsp):
// background tone, content width, align, spacing in four steps, columns; then reveal on scroll, show on each
// device, the anchor and custom code. The controls write the same section layout the DAWN inspector writes.
// The stored tone ids are the day theme's colour words; the names a person reads are roles, true on a night theme too.
const TONES: { id: SectionTone; label: string }[] = (['white', 'sand', 'pastel', 'ink'] as const).map((id) => ({ id, label: SECTION_TONE_LABELS[id] }))
const WIDTHS: { id: SectionWidth; label: string }[] = [{ id: 'narrow', label: 'Narrow' }, { id: 'default', label: 'Default' }, { id: 'wide', label: 'Wide' }, { id: 'full', label: 'Full' }]
/** The design's four spacing steps (editor.js `PAD`): Tight 32, Snug 56, Default 88, Roomy 120 pixels. */
export const DESIGN_PAD = [32, 56, 88, 120] as const
const PAD_LABEL = ['Tight', 'Snug', 'Default', 'Roomy'] as const
const nearestPad = (px: number) => DESIGN_PAD.reduce<number>((best, step, index) => Math.abs(step - px) < Math.abs(DESIGN_PAD[best] - px) ? index : best, 0)
const DEVICE_LABEL: Record<Device, string> = { desktop: 'Desktop', tablet: 'Tablet', phone: 'Phone' }

/** Position and size (LIVE-2600 phase 2): the picked element's column, width, row, rows and height on this device. */
const BOX_FIELDS: { field: ElementBoxField; label: string; min: number; max: number; hint?: string }[] = [
  { field: 'column', label: 'Column', min: 1, max: 12, hint: 'of 12' },
  { field: 'span', label: 'Width', min: 1, max: 12, hint: 'columns' },
  { field: 'row', label: 'Row', min: 1, max: 100 },
  { field: 'rowSpan', label: 'Rows tall', min: 1, max: 100 },
  { field: 'height', label: 'Height', min: 40, max: 1600, hint: 'px' },
]
const PIN_LABEL: Record<PinAnchor, string> = { 'top-left': 'Top left corner', top: 'Top edge', 'top-right': 'Top right corner', left: 'Left edge', center: 'Centre', right: 'Right edge', 'bottom-left': 'Bottom left corner', bottom: 'Bottom edge', 'bottom-right': 'Bottom right corner' }
export function ElementPositionFields({ element, display, device, onDisplay }: { element: { name: string; label: string }; display: SectionDisplay; device: Device; onDisplay: (value: SectionDisplay) => void }) {
  const pin = display.pins?.[element.name]
  const pinField = <label className={k('we-field')}>Pin to<Select wrapperClassName="!contents [&>svg]:hidden" className="we-select" aria-label={`Pin ${element.label}`} value={pin?.anchor ?? ''} onChange={(e) => onDisplay(setElementPin(display, element.name, e.target.value ? { anchor: e.target.value as PinAnchor, x: pin?.x ?? 0, y: pin?.y ?? 0 } : null))}><option value="">Nothing: sits in the grid</option>{PIN_ANCHORS.map((anchor) => <option key={anchor} value={anchor}>{PIN_LABEL[anchor]}</option>)}</Select></label>
  if (pin) return <div className={k('we-field')} role="group" aria-label={`${element.label}: pinned on ${DEVICE_LABEL[device].toLowerCase()}`} data-element-pin={element.name}>
    {pinField}
    {(['x', 'y'] as const).map((axis) => <label key={axis} className={k('we-field')}>{axis === 'x' ? 'Across' : 'Down'}<span>% of the section</span><Input variant="seamless" type="number" inputMode="decimal" step={1} aria-label={`${element.label} offset ${axis === 'x' ? 'across' : 'down'}`} value={pin[axis]} onChange={(e) => onDisplay(setElementPin(display, element.name, { ...pin, [axis]: Number(e.target.value) || 0 }))} /></label>)}
    <p className={k('we-note')}>A pinned element sits over the section, so check its words still read clearly over what is behind them.</p>
  </div>
  const box = elementBox(display, element.name)
  if (!box) return <>{pinField}<p className={k('we-note')}>Drag {element.label} on the page once to place this section on its grid; then its position and size can be set here.</p></>
  const set = (field: ElementBoxField, value: number | undefined) => { const next = setElementBox(display, element.name, field, value); if (next) onDisplay(next) }
  return <div className={k('we-field')} role="group" aria-label={`${element.label}: position and size on ${DEVICE_LABEL[device].toLowerCase()}`} data-element-position={element.name}>
    <span className="l">{element.label} <em>{DEVICE_LABEL[device]}</em></span>
    {pinField}
    {BOX_FIELDS.map(({ field, label, min, max, hint }) => {
      const value = box[field]
      return <label key={field} className={k('we-field')}>{label}{hint && <span>{hint}</span>}<Input variant="seamless" type="number" inputMode="numeric" min={min} max={max} step={1} placeholder={field === 'height' ? 'Fits content' : field === 'rowSpan' ? '1' : undefined} aria-label={`${element.label} ${label.toLowerCase()}`} value={value ?? ''} onChange={(e) => { const raw = e.target.value.trim(); set(field, raw === '' ? undefined : Number(raw)) }} /></label>
    })}
    {box.height !== undefined && <button type="button" className={k('we-row')} onClick={() => set('height', undefined)}>Fit height to content</button>}
  </div>
}

function AnchorField({ value, fallback, onCommit }: { value?: string; fallback: string; onCommit: (anchor: string | undefined) => void }) {
  const [buffer, setBuffer] = useState<string | null>(null)
  const shown = buffer ?? value ?? ''
  return <div className="fld"><label htmlFor="we-anchor">Anchor link <em>#{cleanSectionAnchor(shown) ?? fallback}</em></label><Input id="we-anchor" className="in" value={shown} placeholder={fallback} maxLength={60} onChange={(e) => setBuffer(e.target.value)} onBlur={() => { if (buffer === null) return; onCommit(cleanSectionAnchor(buffer)); setBuffer(null) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setBuffer(null) }} /></div>
}

export function WebsiteInspector({ config, block, doc, device, metadata, sourceSettingsHref, focus, onFieldFocus, onChange: emitChange, onDisplay, tab, part, live: liveOverride, visibility, onVisibility, onBase, element = null, coach }: {
  /** The element picked on the canvas or in Layers (its data-el name and its Layers label): the Design tab gains Position and size. */
  element?: { name: string; label: string } | null
  /** The Site Editor's inspector sub-tab. Without one, every group shows (the inspector stands alone). */
  tab?: 'content' | 'design' | 'advanced'
  config: Config; block: ContentItem; doc: Data; device: Device; metadata?: Metadata; sourceSettingsHref?: string
  /** The field the canvas selection came from: the inspector opens it, scrolls to it and lights it. */
  focus?: Pick<FieldFocus, 'field' | 'path'> | null
  /** A field focused here, so the canvas can light its words. Null when focus leaves the fields. */
  onFieldFocus?: (focus: Pick<FieldFocus, 'field' | 'path'> | null) => void
  onChange: (props: Record<string, unknown>) => void; onDisplay: (value: SectionDisplay | null) => void
  /** Frequency only: whether the block reads Space data (lib/sites/editor/block-meta.ts), per-device
   *  visibility and its switch, and the base (all-device) tone / width / anchor. */
  live?: boolean; visibility?: Record<Device, boolean>; onVisibility?: (device: Device, visible: boolean) => void
  onBase?: (patch: Pick<SectionDisplay, 'tone' | 'width' | 'anchor'>) => void
  /** The Frequency inspector's tab (skin.ts): Content is the fields and their sources, Design the layout,
   *  spacing and breakpoints, Advanced the animation, custom code and visibility. Omitted (DAWN), every
   *  part renders in one column as it always has. The controls and their handlers are the same either way. */
  part?: 'content' | 'design' | 'advanced'
  /** Vera's questions for this section (LIVE-4636), drawn under its fields on the Content part. Present only while the
   *  coach's switch is on; it sits inside the inspector so "Answer this" can move the cursor to a field here. */
  coach?: ReactNode
}) {
  // `tab` is the DAWN Site Editor's sub-tab (LIVE-907), `part` the Frequency kit's (skin.ts); either narrows the groups.
  const show = (p: 'content' | 'design' | 'advanced') => (!part || part === p) && (!tab || tab === p)
  const [screens, setScreens] = useState<PushRequest[]>([])
  const root = useRef<HTMLDivElement>(null)
  const [lit, setLit] = useState<string | null>(null)
  // The fields show the words the owner SEES: a kit's `{{slot|sample}}` token resolves against the Space's shared
  // content (lib/spaces/content-slots.ts). What is saved keeps the token unless the owner changed that field.
  const storedProps = normalizeWebsiteFields(block).props
  const editableProps = bindSlots(storedProps, readSlots(metadata?.space))
  const onChange = (next: Record<string, unknown>) => emitChange(keepSlotTokens(storedProps, editableProps, next))
  const { load, error: sourceError } = useWebsiteFeatureSource()
  const schema = config.components[block.type]?.fields ?? {}
  // Match SpaceOfferings' canonical catalog precedence, including its listed-only public filter.
  const centralOfferings: SpaceOffering[] = block.type === 'SpaceOfferings' && Array.isArray(metadata?.space?.profile?.offerings) ? metadata.space.profile.offerings : []
  const catalogOfferings = centralOfferings.length > 0
  const shownOfferings = centralOfferings.filter((item) => isServiceListed(item) && (item.title || item.blurb))
  const shop = block.type === 'RoleShop' && block.props.live === true
  const catalogShop = shop && hasShopProducts(metadata)
  const shopNote = shop && <ShopSource metadata={metadata} href={sourceSettingsHref} />
  const liveFeatures = block.type === 'FeatureGrid' && ['offerings', 'events', 'memberships', 'tickets'].includes(String(block.props.source))
  useEffect(() => {
    if (liveFeatures && typeof block.props.id === 'string') void load(block.props.id, String(block.props.source))
  }, [liveFeatures, block.props.id, block.props.source, load])
  const fields = Object.fromEntries(Object.entries(schema).filter(([key, f]) => f.type !== 'slot' && f.type !== 'external' && !((liveFeatures || catalogOfferings || catalogShop) && key === 'items')).map(([key, field]) => [key, field.type === 'array' ? { ...field, getItemSummary: (item: unknown, index: number) => {
    const row = item && typeof item === 'object' ? item as Record<string, unknown> : {}
    const title = [row.title, row.name].find((value) => typeof value === 'string' && value.trim())
    return typeof title === 'string' ? title.trim() : field.getItemSummary?.(item, index) || `Item ${index + 1}`
  } } : field])) as FieldsSchema
  const hasExternalSource = Object.values(schema).some((field) => field.type === 'external')
  const sub = screens.at(-1)
  const path = screens.flatMap((screen) => screen.path ?? [])
  const nestedValue = path.reduce<unknown>((value, key) => value && typeof value === 'object' ? (value as Record<string | number, unknown>)[key] : undefined, editableProps)
  const changeNested = (value: Record<string, unknown>) => {
    if (!sub?.path) { sub?.onChange(value); return }
    if (!nestedValue || typeof nestedValue !== 'object') { setScreens([]); return }
    const next = structuredClone(editableProps)
    let parent: Record<string | number, unknown> = next
    for (const key of path.slice(0, -1)) parent = parent[key] as Record<string | number, unknown>
    parent[path.at(-1)!] = value
    onChange(next)
  }
  // Canvas → inspector: open the card the words live in, then scroll to the field and light it.
  const focusKey = focus ? JSON.stringify([focus.field, focus.path]) : null
  const [syncedKey, setSyncedKey] = useState<string | null>(null)
  if (focusKey !== syncedKey) {
    // Adjusted during render (react.dev "adjusting state when a prop changes"), once per new selection.
    setSyncedKey(focusKey)
    if (!focus) setLit(null)
    else {
      const target = inspectorTarget(focus)
      const definition = schema[target.field]
      const items = editableProps[target.field]
      if (target.item !== null && definition?.type === 'array' && Array.isArray(items) && items[target.item] && typeof items[target.item] === 'object') {
        const label = definition.label ?? target.field
        setScreens([{ title: `${label} ${target.item + 1}`, path: [target.field, target.item], fields: (definition.arrayFields ?? {}) as FieldsSchema, value: items[target.item] as Record<string, unknown>, onChange: () => {} }])
      } else setScreens([])
      setLit(target.key)
    }
  }
  useEffect(() => {
    if (!lit) return
    const row = root.current?.querySelector<HTMLElement>(`[data-field="${CSS.escape(lit)}"]`)
    row?.scrollIntoView({ block: 'center', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [lit, screens.length])
  // Inspector → canvas: the field the owner is typing in, with the path of the card screen it sits on.
  const reportFocus = (node: EventTarget | null) => {
    if (!onFieldFocus) return
    const row = (node as HTMLElement | null)?.closest?.('[data-field]') as HTMLElement | null
    const key = row?.dataset.field
    if (!key) return
    setLit(key)
    onFieldFocus(path.length ? { field: String(path[0]), path: [...path.slice(1), key] } : { field: key, path: [] })
  }
  const litField = lit ? (sub?.fields ?? fields)[lit] : undefined
  const litLabel = lit ? (litField && 'label' in litField && typeof litField.label === 'string' ? litField.label : lit) : null
  const display = sectionDeviceLayout(doc, block.props.id!, device)
  const shows = show
  const live = /^(SpaceEvents|LiveEvents|SpaceCommunity|CirclesGrid|SpacePractices|SpaceFAQ)$/.test(block.type) || liveFeatures
  const fq = FQ_EDITOR && !!part
  const base = (doc.root.props?.websiteLayout?.[block.props.id!]?.desktop ?? {}) as SectionDisplay
  const grid = liveOverride || liveFeatures || Object.values(schema).some((field) => field.type === 'array')
  // Tablet and phone (PROG-E5): each breakpoint setting says where its value comes from, and an override has its
  // own reset that clears that one setting on this device and nothing else. Desktop is the base, so it shows none.
  const source = (field: BreakpointField, label: string) => {
    if (device === 'desktop') return null
    const from = sectionFieldSource(doc, block.props.id!, device, field)
    return <p className={k('we-note')} data-breakpoint-source={field} data-source={from ?? 'theme'}>
      {breakpointSourceLabel(device, from)}
      {from === device && <button type="button" className={k('we-row')} aria-label={`Reset ${label} to desktop`} onClick={() => onDisplay(resetSectionField(doc, block.props.id!, device, field))}>Reset to desktop</button>}
    </p>
  }
  const moreLayout = <>
    {block.type === 'Zigzag' && <div className={k('we-field')}><span className="l">Layout</span><div className={k('we-actions')}>{(['left', 'right', 'stacked'] as const).map((preset) => <button type="button" className={k('we-action secondary')} key={preset} aria-pressed={preset === 'stacked' ? display.columns === 1 : display.columns !== 1 && (editableProps.mediaSide ?? 'left') === preset} onClick={() => { const next = sectionLayoutPreset(editableProps, display, preset); onChange(next.props); onDisplay(next.display) }}>{preset === 'left' ? 'Photo left' : preset === 'right' ? 'Photo right' : 'Stacked'}</button>)}</div></div>}
    <label className={k('we-field')}>Column gap <span>{display.gap === undefined ? 'Theme default' : `${display.gap}px`}</span><Input variant="seamless" aria-label="Column gap" type="range" min={0} max={96} step={4} value={display.gap ?? 0} onChange={(e) => onDisplay({ ...display, gap: Number(e.target.value) })} /></label>
    {source('gap', 'column gap')}
    <label className={k('we-field')}>Heading size <span>{display.textSize ?? 0}px · 0 uses theme</span><Input variant="seamless" aria-label="Heading size" type="range" min={0} max={120} step={2} value={display.textSize ?? 0} onChange={(e) => onDisplay({ ...display, textSize: Number(e.target.value) })} /></label>
    {source('textSize', 'heading size')}
    {(display.padding !== undefined || display.gap !== undefined) && <button type="button" className={k('we-row')} onClick={() => onDisplay({ ...display, padding: undefined, gap: undefined })}>Use theme spacing</button>}
    {device !== 'desktop' && <button type="button" className={k('we-row')} onClick={() => onDisplay(null)}>Reset {device} overrides</button>}
  </>
  // The lit row below wears the editor's own ink (--x-violet-deep, editor.css). On the editor root --th-accent
  // is the SITE's accent, and the chrome does not wear the Site (LIVE-2308).
  if (fq && part === 'content' && !sub) {
    // The design's content tab: the live note in its words, then the fields with their character counts.
    return <div ref={root} className="we-inspector" data-lit={lit ?? undefined} onFocusCapture={(e) => reportFocus(e.target)}>
      {lit && <style>{`.we-inspector [data-field="${CSS.escape(lit)}"]{box-shadow:inset 0 0 0 1px color-mix(in srgb,var(--x-violet-deep) 45%,transparent);background:color-mix(in srgb,var(--x-violet-deep) 6%,transparent)}`}</style>}
      {litLabel && <div className="we-editing" role="status">Editing <strong>{litLabel}</strong></div>}
      {block.type === 'FeatureGrid' && <label className="fld"><span className="l">Content source</span><Select wrapperClassName="!contents [&>svg]:hidden" className="we-select" value={liveFeatures ? String(block.props.source) : 'custom'} onChange={(e) => onChange({ ...block.props, source: e.target.value })}><option value="custom">Authored cards</option><option value="offerings">Space offerings</option><option value="events">Space events</option><option value="memberships">Space memberships</option><option value="tickets">Space tickets</option></Select></label>}
      {liveFeatures && sourceError && <p className="note err" role="alert">{sourceError}</p>}
      {shopNote}
      {block.type !== 'RoleShop' && (live || liveOverride || catalogOfferings || hasExternalSource) && <div className="note"><b>Live from your Space.</b> Dates, hosts and prices update on their own. These fields set how they look here.{sourceSettingsHref && <> <a href={sourceSettingsHref} target="_blank" rel="noreferrer">Edit in your Space</a></>}</div>}
      {catalogOfferings && shownOfferings.length > 0 && <ul className="note">{shownOfferings.map((item, index) => <li key={index}>{item.title || item.blurb}</li>)}</ul>}
      <FieldForm counts fields={fields} value={editableProps} onChange={onChange} onPushScreen={(s) => setScreens((stack) => [...stack, s])} />
      {coach}
    </div>
  }
  if (fq && part === 'design') {
    const pad = display.padding === undefined ? null : nearestPad(display.padding)
    return <>
      <div className="fld"><span className="l">Background <em>{base.tone ? TONES.find((t) => t.id === base.tone)?.label : 'Theme'}</em></span><div className="opts" role="group" aria-label="Background">{TONES.map((t) => <button type="button" key={t.id} className={on(base.tone === t.id).trim() || undefined} aria-pressed={base.tone === t.id} onClick={() => onBase?.({ tone: base.tone === t.id ? undefined : t.id })}><i data-tone={t.id} aria-hidden />{t.label}</button>)}</div></div>
      <div className="fld"><span className="l">Content width</span><div className="opts" role="group" aria-label="Content width">{WIDTHS.map((w) => { const active = (base.width ?? 'default') === w.id; return <button type="button" key={w.id} className={on(active).trim() || undefined} aria-pressed={active} onClick={() => onBase?.({ width: w.id === 'default' ? undefined : w.id })}><i data-width={w.id} aria-hidden />{w.label}</button> })}</div></div>
      <div className="fld"><span className="l">Align <em>{DEVICE_LABEL[device]}</em></span><div className="seg" role="group" aria-label="Align">{(['left', 'center'] as const).map((a) => { const active = (display.align ?? 'left') === a; return <button type="button" key={a} className={on(active).trim() || undefined} aria-pressed={active} onClick={() => onDisplay({ ...display, align: a })}>{a === 'left' ? 'Left' : 'Center'}</button> })}</div>{source('align', 'align')}</div>
      <div className="fld"><label htmlFor="we-pad">Space above and below <em>{pad === null ? 'Theme' : PAD_LABEL[pad]}</em></label><div className="range"><Input id="we-pad" type="range" min={0} max={3} step={1} value={pad ?? 2} aria-valuetext={pad === null ? 'Theme spacing' : `${PAD_LABEL[pad]}, ${DESIGN_PAD[pad]} pixels`} onChange={(e) => onDisplay({ ...display, padding: DESIGN_PAD[Number(e.target.value)] })} /><output htmlFor="we-pad">{pad === null ? 'Theme' : `${DESIGN_PAD[pad]}px`}</output></div>{source('padding', 'space above and below')}</div>
      {grid && <div className="fld"><label htmlFor="we-cols">Columns <em>{device}</em></label><div className="range"><Input id="we-cols" type="range" min={1} max={4} step={1} value={display.columns ?? 3} onChange={(e) => onDisplay({ ...display, columns: Number(e.target.value) })} /><output htmlFor="we-cols">{display.columns ?? 'Theme'}</output></div>{source('columns', 'columns')}</div>}
      {element && <details className="drw" open><summary>Position and size</summary><ElementPositionFields element={element} display={display} device={device} onDisplay={onDisplay} /></details>}
      <details className="drw"><summary>More layout</summary>{moreLayout}</details>
    </>
  }
  if (fq && part === 'advanced') {
    return <>
      <div className="fld"><span className="l">Reveal on scroll</span><div className="seg" role="group" aria-label="Reveal on scroll">{([['none', 'None'], ['fade', 'Fade'], ['rise', 'Rise']] as const).map(([id, label]) => { const active = (display.animation ?? 'none') === id; return <button type="button" key={id} className={on(active).trim() || undefined} aria-pressed={active} onClick={() => onDisplay({ ...display, animation: id })}>{label}</button> })}</div></div>
      {visibility && onVisibility && <div className="fld"><span className="l">Show on</span>{(['desktop', 'tablet', 'phone'] as const).map((d) => <div className="tg" key={d}><span>{DEVICE_LABEL[d]}</span><button type="button" className={`sw${on(visibility[d])}`} role="switch" aria-checked={visibility[d]} aria-label={`Show on ${d}`} onClick={() => onVisibility(d, !visibility[d])} /></div>)}</div>}
      {onBase && <AnchorField key={block.props.id} value={base.anchor} fallback={slugify(String(config.components[block.type]?.label ?? block.type))} onCommit={(anchor) => onBase({ anchor })} />}
      <details className="drw"><summary>Custom code</summary><label className="fld">Class name<Input className="in" value={display.className ?? ''} onChange={(e) => onDisplay({ ...display, className: e.target.value })} placeholder="my-section" /></label><label className="fld">Data attributes<Input className="in" value={display.attributes ?? ''} onChange={(e) => onDisplay({ ...display, attributes: e.target.value })} placeholder="data-campaign=autumn" /></label></details>
    </>
  }
  return <div ref={root} className="we-inspector" data-lit={lit ?? undefined} onFocusCapture={(e) => reportFocus(e.target)}>
    {lit && <style>{`.we-inspector [data-field="${CSS.escape(lit)}"]{box-shadow:inset 3px 0 0 var(--x-violet-deep);background:color-mix(in srgb,var(--x-violet-deep) 9%,transparent)}`}</style>}
    {litLabel && <div className="we-editing" role="status">Editing <strong>{litLabel}</strong>{sub && <span>in {sub.title}</span>}</div>}
    {shows('content') && <>
    {block.type === 'FeatureGrid' && <label className={k('we-field')}>Content source<Select wrapperClassName="!contents [&>svg]:hidden" className="we-select" value={liveFeatures ? String(block.props.source) : 'custom'} onChange={(e) => onChange({ ...block.props, source: e.target.value })}><option value="custom">Authored cards</option><option value="offerings">Space offerings</option><option value="events">Space events</option><option value="memberships">Space memberships</option><option value="tickets">Space tickets</option></Select></label>}
    {liveFeatures && sourceError && <p className={k('we-note')} role="alert">{sourceError}</p>}
    {shopNote}
    {catalogOfferings && <div className={k('we-proposal')}><strong>Live Space offerings</strong><p>These cards come from your Space’s services catalog. Edit titles, details and prices there; this section controls their presentation.</p><ul>{shownOfferings.map((item, index) => <li key={index}>{item.title || item.blurb}</li>)}</ul>{shownOfferings.length === 0 && <p>No listed offerings are visible.</p>}{sourceSettingsHref && <a className={k('we-row')} href={sourceSettingsHref} target="_blank" rel="noreferrer">Edit Space offerings</a>}</div>}
    {hasExternalSource && <div className={k('we-proposal')}><strong>Connected content</strong><p>This content is managed in your Space. Website controls change its presentation.</p>{sourceSettingsHref && <a className={k('we-row')} href={sourceSettingsHref} target="_blank" rel="noreferrer">Edit source content</a>}</div>}
    {live && <div className={k('we-proposal')}><strong>Live from your Space</strong><p>Published dates and listings update automatically. These fields control how they appear here.</p></div>}
    {sub && <button type="button" className={k('we-row')} onClick={() => setScreens((s) => s.slice(0, -1))}><ChevronLeft size={16} />{sub.title}</button>}
    {!tab && !part && <div className={k('we-caption')}>Content</div>}
    <FieldForm fields={sub?.fields ?? fields} value={sub ? (sub.path && nestedValue && typeof nestedValue === 'object' ? nestedValue as Record<string, unknown> : sub.value) : editableProps} onChange={sub ? changeNested : onChange} onPushScreen={(s) => setScreens((stack) => [...stack, s])} />
    {!sub && coach}
    {block.type === 'Zigzag' && <div className={k('we-field')}><span>Layout</span><div className={k('we-actions')}>{(['left', 'right', 'stacked'] as const).map((preset) => <button type="button" className={k('we-action secondary')} key={preset} aria-pressed={preset === 'stacked' ? display.columns === 1 : display.columns !== 1 && (editableProps.mediaSide ?? 'left') === preset} onClick={() => { const next = sectionLayoutPreset(editableProps, display, preset); onChange(next.props); onDisplay(next.display) }}>{preset === 'left' ? 'Photo left' : preset === 'right' ? 'Photo right' : 'Stacked'}</button>)}</div></div>}
    </>}
    {shows('design') && <>
    {!tab && !part && <div className={k('we-caption')}>Section</div>}
    {element && <details className={k('we-drawer')} open><summary>Position and size</summary><ElementPositionFields element={element} display={display} device={device} onDisplay={onDisplay} /></details>}
    <details className={k('we-drawer')} open><summary>Spacing</summary>
      <label className={k('we-field')}>Column gap <span>{display.gap === undefined ? 'Theme default' : `${display.gap}px`}</span><Input variant="seamless" aria-label="Column gap" type="range" min={0} max={96} step={4} value={display.gap ?? 0} onChange={(e) => onDisplay({ ...display, gap: Number(e.target.value) })} /></label>
      {source('gap', 'column gap')}
      <label className={k('we-field')}>Space above and below <span>{display.padding === undefined ? 'Theme default' : `${display.padding}px`}</span><Input variant="seamless" aria-label="Section spacing" type="range" min={0} max={SECTION_SPACING_STEPS.length - 1} step={1} value={Math.max(0, SECTION_SPACING_STEPS.findIndex((step) => step === snapSectionSpacing(display.padding ?? 0)))} onChange={(e) => onDisplay({ ...display, padding: SECTION_SPACING_STEPS[Number(e.target.value)] })} /></label>
      {source('padding', 'space above and below')}
      <button type="button" className={k('we-row')} onClick={() => onDisplay({ ...display, padding: undefined, gap: undefined })}>Use theme spacing</button>
    </details>
    <details className={k('we-drawer')} open={tab === 'design' || undefined}><summary>Breakpoints</summary><div className={k('we-note')}>{device === 'desktop' ? 'Desktop is the base layout. Tablet and phone inherit it.' : `You are editing ${device} only. Unchanged values inherit the desktop layout.`}</div>
      <label className={k('we-field')}>Columns<Select wrapperClassName="!contents [&>svg]:hidden" className="we-select" value={display.columns ?? ''} onChange={(e) => onDisplay({ ...display, columns: e.target.value ? Number(e.target.value) : undefined })}><option value="">Theme default</option>{[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n}</option>)}</Select></label>
      {source('columns', 'columns')}
      <label className={k('we-field')}>Heading size <span>{display.textSize ?? 0}px · 0 uses theme</span><Input variant="seamless" aria-label="Heading size" type="range" min={0} max={120} step={2} value={display.textSize ?? 0} onChange={(e) => onDisplay({ ...display, textSize: Number(e.target.value) })} /></label>
      {source('textSize', 'heading size')}
      <label className={k('we-field')}>Text alignment<Select wrapperClassName="!contents [&>svg]:hidden" className="we-select" value={display.align ?? ''} onChange={(e) => onDisplay({ ...display, align: e.target.value ? e.target.value as 'left' | 'center' | 'right' : undefined })}><option value="">Theme default</option><option value="left">Left</option><option value="center">Center</option><option value="right">Right</option></Select></label>
      {source('align', 'text alignment')}
      {device !== 'desktop'  && <button type="button" className={k('we-row')} onClick={() => onDisplay(null)}>Reset {device} overrides</button>}
    </details>
    </>}
    {shows('advanced') && <>
    <details className={k('we-drawer')} open={tab === 'advanced' || undefined}><summary>Animation</summary><label className={k('we-field')}>Reveal on scroll<Select wrapperClassName="!contents [&>svg]:hidden" className="we-select" value={display.animation ?? 'none'} onChange={(e) => onDisplay({ ...display, animation: e.target.value as 'none' | 'fade' | 'rise' })}><option value="none">None</option><option value="fade">Fade in</option><option value="rise">Rise in</option></Select></label></details>
    <details className={k('we-drawer')}><summary>Custom code</summary><label className={k('we-field')}>Class name<Input variant="seamless" value={display.className ?? ''} onChange={(e) => onDisplay({ ...display, className: e.target.value })} placeholder="my-section" /></label><label className={k('we-field')}>Data attributes<Input variant="seamless" value={display.attributes ?? ''} onChange={(e) => onDisplay({ ...display, attributes: e.target.value })} placeholder="data-campaign=autumn" /></label><p className={k('we-note')}>Theme classes and data attributes apply to this section.</p></details>
    <details className={k('we-drawer')} open={tab === 'advanced' || undefined}><summary>Visibility</summary><label className={k('we-field')}><span><Input variant="seamless" type="checkbox" className="we-check" checked={display.hidden ?? false} onChange={(e) => onDisplay({ ...display, hidden: e.target.checked })} /> Hide on {device === 'desktop' ? 'all devices' : device}</span></label></details>
    </>}
  </div>
}


function ChromeTextField({ label, value, maxLength, onCommit }: { label: string; value: string; maxLength: number; onCommit: (value: string) => boolean }) {
  const [buffer, setBuffer] = useState<string | null>(null)
  const [error, setError] = useState(false)
  const commit = () => {
    if (buffer === null) return
    if (onCommit(buffer)) { setBuffer(null); setError(false) } else setError(true)
  }
  return <label className={k('we-field')}>{label}<Input variant="seamless" aria-label={label} aria-invalid={error || undefined} maxLength={maxLength} value={buffer ?? value} onChange={(event) => { setBuffer(event.target.value); setError(false) }} onBlur={commit} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); event.currentTarget.blur() } else if (event.key === 'Escape') { setBuffer(null); setError(false) } }} />{error && <span role="alert">{label === 'Header button link' ? 'Use a website path, #anchor or HTTPS address.' : 'Enter a name or button label.'}</span>}</label>
}

/** Global website chrome edits stay in the website draft; linked live sources remain authoritative. */
export function WebsiteChromeInspector({ area, chrome, defaults, sourceSettingsHref, onChange, onTheme, onPages, onMenu }: {
  area: 'header' | 'footer'; chrome?: WebsiteChrome
  defaults: { name: string; tagline: string | null; cta: { label: string; href: string } | null }
  sourceSettingsHref?: string; onChange: (value: WebsiteChrome) => void
  onTheme: () => void; onPages: () => void
  /** Opens the shared menu and logo editor (components/spaces/site-menu-editor.tsx). */
  onMenu?: () => void
}) {
  const value = resolveWebsiteChrome({ chrome }, defaults)
  const commit = (next: WebsiteChrome) => { if (!validWebsiteChrome(next)) return false; onChange(next); return true }
  const reset = (key: keyof WebsiteChrome) => { const next = { ...chrome }; delete next[key]; onChange(next) }
  return <>
    <p className={k('we-note')}>Changes apply to the {area} across every website page.</p>
    <ChromeTextField label="Website name" maxLength={100} value={value.name} onCommit={(name) => commit({ ...chrome, name })} />
    {chrome?.name !== undefined && <button type="button" className={k('we-row')} onClick={() => reset('name')}>Use Space name</button>}
    {area === 'header' ? <>
      {onMenu && <button type="button" className={k('we-row')} onClick={onMenu}>Edit menu and logo</button>}
      <button type="button" className={k('we-row')} onClick={onTheme}>Edit logo and brand colors</button>
      <div className={k('we-field')}><span>Header button</span><label><Input variant="seamless" type="checkbox" aria-label="Show header button" checked={value.cta !== null} onChange={(e) => onChange({ ...chrome, cta: e.target.checked ? defaults.cta ?? { label: 'Contact', href: '/contact' } : null })} /> Show button</label></div>
      {value.cta && <>
        <ChromeTextField label="Header button label" maxLength={80} value={value.cta.label} onCommit={(label) => commit({ ...chrome, cta: { ...value.cta!, label } })} />
        <ChromeTextField label="Header button link" maxLength={2000} value={value.cta.href} onCommit={(href) => commit({ ...chrome, cta: { ...value.cta!, href } })} />
      </>}
      {chrome && Object.prototype.hasOwnProperty.call(chrome, 'cta') && <button type="button" className={k('we-row')} onClick={() => reset('cta')}>Use Space header button</button>}
    </> : <>
      <label className={k('we-field')}>Footer tagline<Input variant="seamless" aria-label="Footer tagline" maxLength={500} value={value.tagline ?? ''} onChange={(e) => onChange({ ...chrome, tagline: e.target.value || null })} /></label>
      {chrome && Object.prototype.hasOwnProperty.call(chrome, 'tagline') && <button type="button" className={k('we-row')} onClick={() => reset('tagline')}>Use Space tagline</button>}
      <p className={k('we-note')}>The copyright year updates automatically. The Frequency Partner link identifies your website provider.</p>
    </>}
    <button type="button" className={k('we-row')} onClick={onPages}>Edit page navigation</button>
    <div className={k('we-proposal')}><strong>Live from your Space</strong><p>The seasonal strip, next event and authorized admin links use their original sources.</p>{sourceSettingsHref && <a className={k('we-row')} href={sourceSettingsHref} target="_blank" rel="noreferrer">Open Space settings</a>}</div>
  </>
}
