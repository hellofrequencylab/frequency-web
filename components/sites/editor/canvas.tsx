'use client'

import { askText } from '@/lib/ui/ask'
import { useState, useRef, useEffect, useCallback, type ReactNode, type MouseEvent, type ComponentProps, type CSSProperties } from 'react'
import type { SpaceThemeId } from '@/lib/theme/space-themes'
import { createPortal } from 'react-dom'
import { ArrowUp, ArrowDown, Copy, MessageSquare, Trash2, Eye, EyeOff, Bold, Italic, Link, AlignLeft, Type } from 'lucide-react'
import { safeUrl, sanitizeInlineHtml } from '@/lib/entity-blocks/block-content'
import type { Config, Metadata, Data, ContentItem } from '@/lib/page-editor/types'
import type { MwLive } from '@/lib/sites/menswork-data'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import { mensworkSeason } from '@/lib/theme/menswork'
import { seasonOf } from '@/lib/theme/astrology-wheel'
import { aidenTyackScheme } from '@/lib/theme/aiden-tyack'
import { networkScheme } from '@/lib/theme/network'
import { shearScheme } from '@/lib/theme/shear'
import { boutiqueScheme } from '@/lib/theme/boutique'
import { coworkScheme } from '@/lib/theme/cowork'
import { networkKitScheme } from '@/lib/theme/network-kit'
import { websiteThemeVars, WEBSITE_TOKEN_CSS } from '@/lib/sites/editor/theme'
import { fieldTextTargets, type FieldFocus } from '@/lib/sites/editor/field-sync'
import { findInlineTextMatch, inlineTextValue, inlineFieldValue, replaceInlineField, replaceInlineTextSegment, type InlineTextMatch } from '@/lib/sites/editor/inline-edit'
import { attachElementHandles } from './element-handles'
import { elementAt, elementLabel as namedElementLabel, findElement, sectionElements, sectionIdFor, type LayerElement } from '@/lib/sites/editor/element-sync'
import { isElementName } from '@/lib/sites/element-layout'
import { EDITABLE_GRIDS, dragElementPlacement, placeElementWithoutOverlap, sectionDeviceLayout, snapSectionSpacing, SECTION_SPACING_STEPS } from '@/lib/sites/editor/layout'
import type { WebsiteTheme, Device, SiteComment, SectionDisplay, WebsitePresence, WebsiteSnapshot } from '@/lib/sites/editor/state'
import { resolveWebsiteChrome, resolveWebsiteChromeCta } from '@/lib/sites/editor/state'
import { WebsiteDocument } from '../website-document'
import { SiteChrome, siteHref } from '../site-chrome'
import { travelChromeOf } from '@/lib/sites/travel-chrome'
import { FREQUENCY_PAGE_CSS } from '../frequency-page-css'
import { FQ_EDITOR, k } from './skin'
import { TryItOnSheet } from '../theme-preview-swap'
import { FqIcon } from '@/components/frequency/icon'
import { editorBlockMeta } from '@/lib/sites/editor/block-meta'
import { bindSlots, readSlots } from '@/lib/spaces/content-slots'
import { NETWORK_BLOCK_CSS, docHasNetworkBlocks } from '../network-css'
import { SectionIcon } from './section-icon'
import { DanielTyackSitePreview } from './daniel-tyack-site-preview'
import { CopperArmorySitePreview } from './copper-armory-site-preview'
import { alloyMetal } from '@/lib/theme/alloy'
import { AlloySitePreview } from './alloy-site-preview'
import { useKitEditing } from './kit-editing'
import { isKitSectionKey } from '@/lib/sites/theme-sections'

const CANVAS_CSS = `
html,body{margin:0;min-height:100%;}body{background:var(--th-bg)}
.we-canvas-root{position:relative}.we-canvas-root:not([data-preview]){padding-bottom:32px}.we-chrome-edit{position:absolute;right:12px;top:8px;z-index:9;width:auto;padding:4px 8px;background:var(--ed-field);border:1px solid var(--ed-line);border-radius:var(--th-r);color:var(--th-secondary);font:600 11px var(--th-body-render);cursor:pointer}.we-chrome-edit:last-child{top:auto;bottom:8px}.we-chrome-edit:focus-visible{outline:1px solid var(--th-accent)}.we-section{position:relative;outline:0;min-height:36px}
.we-section [data-manipulating=true]{background-image:linear-gradient(to right,color-mix(in srgb,var(--th-accent) 25%,transparent) 1px,transparent 1px),linear-gradient(to bottom,color-mix(in srgb,var(--th-accent) 15%,transparent) 1px,transparent 1px);background-size:calc(100% / 12) 100%,100% 48px}.we-section[data-selected=true]{outline:1px solid var(--th-accent);outline-offset:-1px}
.we-section .site-doc-section{animation:none!important}.we-section[data-hidden=true]{opacity:.5}.we-section[data-drop-target=true]{outline:2px dashed var(--th-accent);outline-offset:-2px}.we-section-label{cursor:grab;border:0}.we-section:focus-visible{outline:2px solid var(--th-accent-text);outline-offset:-2px}
.we-section-label{position:absolute;right:12px;top:8px;z-index:4;font:600 11px var(--th-body-render);display:flex;gap:6px;align-items:center;padding:4px 8px;background:var(--ed-field);color:var(--th-secondary);border-radius:var(--th-r)}
.we-section:not(:hover):not([data-selected=true]) .we-section-label{opacity:0}
.we-micro{position:sticky;top:8px;display:flex;align-items:center;gap:2px;z-index:5;width:max-content;margin:0 auto -42px;padding:4px;background:var(--ed-field);border:1px solid var(--th-muted);color:var(--th-text);border-radius:var(--th-r)}
.we-micro button{display:grid;place-items:center;width:32px;height:32px;border:0;background:transparent;color:inherit;cursor:pointer}.we-micro button:hover{background:var(--ed-chrome)}.we-micro button:disabled{opacity:.3;cursor:default}
.we-typography{position:relative}.we-typography summary{display:grid;place-items:center;width:32px;height:32px;cursor:pointer;list-style:none}.we-typography-panel{position:absolute;top:40px;right:0;min-width:190px;display:grid;gap:8px;background:var(--ed-field);border:1px solid var(--ed-line);padding:12px;color:var(--th-text)}.we-typography-panel button{width:auto!important;padding:4px;font-size:11px}.we-typography-panel label{display:grid;gap:4px;font:12px var(--th-body-render)}.we-typography-panel select{background:var(--th-raised);color:var(--th-text);border:1px solid var(--ed-line);padding:5px}.we-spacing-handle{position:absolute;left:calc(50% - 24px);width:48px;height:8px;z-index:7;border:1px solid var(--th-accent);border-radius:4px;background:var(--ed-field);opacity:.75;cursor:ns-resize;touch-action:none}.we-spacing-top{top:0}.we-spacing-bottom{bottom:0}.we-micro button:focus-visible{outline:2px solid var(--th-accent)}
.we-section:has([data-site-text-selected=true]):not([data-manipulating=true]){outline-color:transparent}.we-section [data-site-text-selected=true]{outline:1px solid var(--th-accent);outline-offset:3px;cursor:text}.we-section [data-site-field-focus=true]{outline:2px solid var(--th-accent);outline-offset:4px;border-radius:2px;background:color-mix(in srgb,var(--th-accent) 12%,transparent)}.we-section [contenteditable=true]{outline:1px solid var(--th-accent);outline-offset:3px;cursor:text}
.we-section [data-site-el-selected=true]:not([data-site-text-selected=true]):not(:has([data-site-text-selected=true])):not(:has(>.we-layout-handles)){outline:1px solid var(--th-accent);outline-offset:3px}
.we-collaborator-cursor{position:absolute;z-index:8;pointer-events:none;display:flex;align-items:flex-start;gap:4px;color:var(--th-season);font:700 12px var(--th-body-render);transform:translate(-2px,-2px)}.we-collaborator-cursor>span:first-child{font-size:24px;line-height:1}.we-collaborator-cursor>span:last-child{background:var(--th-season);color:var(--th-on-season);padding:4px 7px;border-radius:var(--th-r);white-space:nowrap}.we-layout-handles{position:absolute;inset:0;pointer-events:none;z-index:6}.we-layout-handles{border:1px solid transparent}.we-layout-handles[data-active=true]{border-color:var(--th-accent)}[data-layout-element=true]:has([data-site-text-selected=true])>.we-layout-handles,[data-layout-element=true][data-site-text-selected=true]>.we-layout-handles{border-color:transparent}.we-layout-handles:not([data-active=true]) button{opacity:0}.we-layout-handles:hover button,.we-layout-handles:focus-within button,.we-layout-handles[data-hover=true] button{opacity:1}.we-layout-handles[data-hover=true]{border-color:color-mix(in srgb,var(--th-accent) 55%,transparent)}.we-section [data-layout-element=true]:not([contenteditable=true]):not([data-site-text-selected=true]){cursor:grab}.we-section a,.we-section img{-webkit-user-drag:none}.we-section [data-manipulating=true],.we-section [data-manipulating=true] *{user-select:none;cursor:grabbing}.we-layout-handles:focus-within{border-color:var(--th-accent)}.we-layout-handles button{pointer-events:auto;position:absolute;width:26px;height:26px;background:var(--ed-field);border:1px solid var(--th-accent);color:var(--th-text);cursor:grab;touch-action:none}.we-move-handle{top:-6px;left:0}.we-resize-handle{bottom:-6px;right:0;cursor:nwse-resize!important}.we-pin{position:absolute;right:12%;top:25%;z-index:6;display:grid;place-items:center;width:30px;height:30px;border-radius:50% 50% 50% 0;background:var(--th-accent);color:var(--th-on-accent);border:1px solid var(--th-muted);font:800 12px var(--th-body-render);cursor:pointer}
.we-insert{display:block;width:100%;height:22px;border:0;background:transparent;color:var(--th-accent-text);font:600 12px var(--th-body-render);cursor:pointer}.we-insert:hover,.we-insert:focus-visible{background:color-mix(in srgb,var(--th-accent) 12%,transparent);outline:1px solid var(--th-accent)}
@media(pointer:coarse){.we-micro button,.we-typography summary,.we-layout-handles button{width:44px;height:44px}.we-section-label{opacity:1!important;min-height:44px;box-sizing:border-box}.we-insert{height:44px}.we-spacing-handle::before{content:'';position:absolute;inset:-18px 0}}
`

// THE SECTION CHROME UNDER FREQUENCY (design_handoff/frequency/templates/admin/editor/editor.css: .sec, .sec .tag,
// .tb, .ins). The canvas is an iframe, so the kit sheet cannot reach it; this restates those rules over the
// canvas's own controls (the same buttons, the same handlers), reading the --fq-* tokens attach() carries in.
// Appended after CANVAS_CSS only when SITE_DESIGN is frequency.
// THE PARTS OUTLINE (BLD-104): under the pointer, the innermost part (a role block's data-part, or a picture) wears a
// dashed accent line, so the owner sees what a click will pick before clicking. The new builder only.
const TAG_CSS = `.we-tag{position:absolute;right:12px;top:8px;z-index:5;min-height:28px;padding:0 10px;border:1px solid var(--th-muted);border-radius:999px;background:var(--th-raised,var(--th-bg));color:var(--th-text);box-shadow:0 6px 16px -10px var(--th-text);font:600 12px var(--th-body-render);cursor:pointer}.we-section[data-selected=true] .we-tag{display:none}@media(pointer:coarse){.we-tag{min-height:44px}}`
const PARTS_CSS = `[data-parts] .we-section [data-part]:hover:not(:has([data-part]:hover)),[data-parts] .we-section img:hover{outline:1px dashed color-mix(in srgb,var(--th-accent) 70%,transparent);outline-offset:2px}[data-parts] .we-section img{cursor:pointer}`

const FQ_CANVAS_CSS = `
.we-section:hover{outline:1.5px dashed color-mix(in oklab,var(--fq-focus-ring) 45%,transparent);outline-offset:-1.5px}
.we-section[data-selected=true]{outline:2px solid var(--fq-focus-ring);outline-offset:-2px}
.we-section[data-hidden=true]{opacity:.35;filter:grayscale(.6)}
.we-section-label{left:10px;right:auto;top:10px;height:28px;padding:0 10px;border-radius:999px;background:var(--fq-focus-ring);color:var(--fq-surface-raised);font:600 12px/1 var(--fq-font-sans);box-shadow:0 8px 20px -10px var(--fq-focus-ring)}
.we-micro{margin:0 10px -46px auto;padding:4px;gap:2px;border:0;border-radius:14px;background:color-mix(in oklab,var(--fq-text-strong) 90%,transparent);color:var(--fq-surface-raised);box-shadow:0 14px 30px -14px var(--fq-text-strong);backdrop-filter:blur(10px)}
.we-micro button,.we-typography summary{border-radius:10px;color:inherit}
.we-micro button:hover{background:color-mix(in oklab,var(--fq-surface-raised) 14%,transparent)}
.we-typography-panel{border:0;border-radius:16px;background:var(--fq-surface-raised);color:var(--fq-text-strong);box-shadow:0 30px 60px -30px var(--fq-text-strong)}
.we-insert{color:transparent;font:600 12px/1 var(--fq-font-sans);border-radius:999px}
.we-insert:hover,.we-insert:focus-visible{outline:0;color:var(--fq-surface-raised);background:var(--fq-focus-ring);clip-path:inset(0 calc(50% - 64px) round 999px)}
.we-section-label .fq-icon{width:14px;height:14px}.we-micro .fq-icon{width:16px;height:16px}
.we-micro-div{width:1px;margin:6px 2px;align-self:stretch;background:color-mix(in oklab,var(--fq-surface-raised) 18%,transparent)}
.we-chrome-edit{border:0;border-radius:999px;padding:6px 12px;background:var(--fq-surface-raised);color:var(--fq-text-strong);font:600 12px/1 var(--fq-font-sans);box-shadow:inset 0 0 0 1px var(--fq-border-hair)}
@media(pointer:coarse){.we-insert{color:var(--fq-focus-ring);background:color-mix(in oklab,var(--fq-focus-ring) 9%,transparent);clip-path:inset(0 calc(50% - 64px) round 999px)}.we-section-label{height:44px}.we-chrome-edit{min-height:44px}}
`

function inlineMarkdown(node: Node): string {
  if (node.nodeType === 3) return node.textContent ?? ''
  const element = node as HTMLElement
  const text = Array.from(node.childNodes).map(inlineMarkdown).join('')
  if (element.classList?.contains('mw-accent')) return `*${text}*`
  if (element.tagName === 'BR') return '\n'
  if (['B', 'STRONG'].includes(element.tagName)) return `**${text}**`
  if (['I', 'EM'].includes(element.tagName)) return `_${text}_`
  if (element.tagName === 'A') {
    const href = element.getAttribute('href') ?? ''
    const safe = safeUrl(href)
    return safe ? `[${text}](${safe})` : text
  }
  return text
}

export function WebsiteCanvas({ doc, theme, device, config, metadata, live, links, nav, origin, title, brandName, logo, brandAccent, selectedId, preview, comments, onSelect, onEdit, onAction, onInsert, onDisplay, onVisibility, onReorder, onCommentPin, people = [], pageSlug = 'home', onCursor, chrome: chromeDraft, onChromeSelect, onTextSelect, focusField = null, look = {}, fullFooter = true, zoom = 100, themeVars, spaceTheme, trySkin, register = theme === 'AidenTyack' || theme === 'Craftsman' ? 'day' : 'night', parts = false, onImage, dials, tags, selectedEl = null, revealEl = 0, onElementSelect, onElements, danielTyackPreview = false, copperArmoryPreview = false, alloyPreview = false, kitDoc, onKitDisplay }: {
  /** The stage zoom, 50 to 100 percent (Site Editor handoff). */
  zoom?: number
  /** Allows the unfinished private theme in this editor canvas for its owner's Space only. */
  danielTyackPreview?: boolean
  /** The consciouscopperarmory Space on its private theme: the canvas shows the kit's real page (LIVE-3174). */
  copperArmoryPreview?: boolean
  /** The published site wears Alloy: frame its real kit pages (LIVE-4290). */
  alloyPreview?: boolean
  /** The home page's document, which holds the placements on a private theme kit's sections (LIVE-4638); the page's own doc when absent. */
  kitDoc?: Data
  /** Writes a kit section's per-device layout to the home page's document (LIVE-4638). */
  onKitDisplay?: (key: string, value: SectionDisplay) => void
  doc: Data; theme: WebsiteTheme; device: Device; config: Config; metadata?: Metadata; live: MwLive; links: SiteLinkMap; origin: string
  title: string; brandName: string; logo?: string | null; brandAccent?: string | null
  /** The page's resolved website tokens (lib/sites/site-render-style.ts siteCanvasVars), the faces and accent the
   *  live page wears; without them the canvas wears the theme contract with the brand accent. */
  themeVars?: CSSProperties
  /** The font set the live page's AccentScope carries (`data-space-theme`), for its per-set type treatment. */
  spaceTheme?: SpaceThemeId
  /** Try it on: the contract skin for the legacy blocks the candidate theme carries (components/sites/theme-preview-swap.tsx). */
  trySkin?: { css: string; themeId: string } | null
  /** New World and Services: the register the Register dial picked. Their sheet keys every colour off `data-th`. */
  register?: 'night' | 'day'
  /** New World and Services: the Type voice, Motion and Images dials, so the preview wears them like the published site. */
  dials?: { type: string; motion: string; image: string }
  nav: { slug: string; label: string }[]
  selectedId: string | null; preview: boolean; comments: SiteComment[]
  onSelect: (id: string) => void; onEdit: (id: string, field: string, value: unknown) => void
  onAction: (id: string, action: 'up' | 'down' | 'copy' | 'comment' | 'delete' | 'hide') => void
  people?: WebsitePresence[]; pageSlug?: string; onCursor?: (cursor: WebsitePresence['cursor']) => void
  onDisplay?: (id: string, value: SectionDisplay) => void
  /** Frequency: show or hide a section on the device being edited, that device only. */
  onVisibility?: (id: string, visible: boolean) => void
  onCommentPin?: (id: string, point: { x: number; y: number }) => void
  onReorder?: (sourceIds: string[], targetId: string) => void
  chrome?: WebsiteSnapshot['chrome']
  onChromeSelect?: (surface: 'header' | 'footer') => void
  onTextSelect?: (selection: { blockId: string; field: string; path: (string | number)[]; value: string } | null) => void
  onInsert: (index: number) => void
  /** Layers per element (LIVE-2678): the named element (data-el) picked in the rail or on the canvas, in the selected section. */
  selectedEl?: string | null
  /** Counts the rail's element picks: each new pick scrolls the element into view when it is off screen. */
  revealEl?: number
  /** A click on the canvas picked a named element of a section (null: the section's own space). */
  onElementSelect?: (blockId: string, name: string | null) => void
  /** The named elements the selected section draws, in reading order, for the rail. */
  onElements?: (blockId: string, elements: LayerElement[]) => void
  /** The inspector field being edited: its words are lit on the canvas and scrolled into view. */
  focusField?: FieldFocus | null
  /** The site's global styles that differ from its theme, and whether its footer is the full one (ADR-1728). */
  look?: ComponentProps<typeof SiteChrome>['look']
  fullFooter?: boolean
  /** The new builder (BLD-104): outline each part under the pointer, so the owner sees what a click will pick. */
  parts?: boolean
  /** The new builder (BLD-104): a click on a picture opens its field, the media picker with its focal point. */
  onImage?: (id: string, src: string) => void
  /** Readiness tags (BLD-204): section id to a short pill, "Sample words · not yours yet" or "Needs a number". */
  tags?: Record<string, string>
}) {
  // Resolved by the same server reader as the public site.
  // The canvas shows the site as a visitor sees it, so the owner's admin links never join its menu or footer (LIVE-3071).
  const chrome = metadata?.websiteChrome as Partial<Pick<ComponentProps<typeof SiteChrome>, 'cta' | 'tagline' | 'seasonNow' | 'themeFonts' | 'footer'>> | undefined
  const effectiveChrome = resolveWebsiteChrome({ chrome: chromeDraft }, { name: brandName, tagline: chrome?.tagline ?? null, cta: chrome?.cta ?? null })
  const pageLinks = nav.map((page) => ({ label: page.label, href: siteHref(links.siteBase, page.slug) }))
  if (links.contactHref && !pageLinks.some((page) => page.href === links.contactHref)) pageLinks.push({ label: 'Contact', href: links.contactHref })
  const [mount, setMount] = useState<HTMLElement | null>(null)
  const frame = useRef<HTMLIFrameElement>(null)
  const editing = useRef<HTMLElement | null>(null)
  const cursorReportedAt = useRef(0)
  const draggingSections = useRef<string[]>([])
  const layoutFocus = useRef<string | null>(null)
  const [textTarget, setTextTarget] = useState<{ id: string; field: string; node: HTMLElement; editing: boolean; rich: boolean } | null>(null)
  const selectedTextNode = useRef<HTMLElement | null>(null)
  // What the scroll effects read without re-running on every edit.
  const latest = useRef({ doc, selectedEl, onElements })
  useEffect(() => { latest.current = { doc, selectedEl, onElements } })
  const beginSelectedEdit = useRef<(() => void) | null>(null)
  // Private theme kits (LIVE-4638): the Daniel Tyack preview draws into the canvas root; Copper Armory and Alloy frame their real
  // public page, whose document arrives once it loads.
  const [kitFrame, setKitFrame] = useState<Document | null>(null)
  const kitFramed = (copperArmoryPreview && theme === 'CopperArmory') || (alloyPreview && theme === 'Alloy')
  const kitHost = danielTyackPreview && theme === 'DanielTyack' && !kitFramed ? mount : kitFramed ? kitFrame : null
  useKitEditing({ host: kitHost, kitDoc: kitDoc ?? doc, device, selectedId, selectedEl, active: !preview && !!onKitDisplay, onSelect, onElementSelect, onElements, onDisplay: onKitDisplay })
  useEffect(() => {
    if (!mount || mount.ownerDocument !== frame.current?.contentDocument || !mount.ownerDocument.defaultView || !selectedId || preview || textTarget?.editing || !onDisplay) return
    const section = Array.from(mount.querySelectorAll<HTMLElement>('.we-section')).find((node) => node.dataset.blockId === selectedId)
    const root = section?.querySelector<HTMLElement>('.site-doc-section')
    if (!root) return
    const cleanup: (() => void)[] = []
    const display = sectionDeviceLayout(doc, selectedId, device)
    for (const edge of ['top', 'bottom'] as const) {
      const button = mount.ownerDocument.createElement('button')
      button.type = 'button'; button.className = `we-spacing-handle we-spacing-${edge}`
      button.setAttribute('aria-label', `Drag ${edge} section spacing`)
      const start = (event: PointerEvent) => {
        if (event.button !== 0 || event.isPrimary === false) return
        event.preventDefault(); event.stopPropagation(); button.focus({ preventScroll: true }); button.setPointerCapture(event.pointerId)
        const original = root.style.paddingBlock
        let next = display.padding ?? 0
        const move = (e: PointerEvent) => { if (e.pointerId !== event.pointerId) return; next = snapSectionSpacing((display.padding ?? 0) + (e.clientY - event.clientY) * (edge === 'top' ? -1 : 1)); root.style.paddingBlock = `${next}px`; button.setAttribute('aria-valuetext', `${next} pixels`) }
        const stop = () => { mount.ownerDocument.removeEventListener('pointermove', move); mount.ownerDocument.removeEventListener('pointerup', end); mount.ownerDocument.removeEventListener('pointercancel', cancel); mount.ownerDocument.removeEventListener('keydown', escape, true); button.removeEventListener('lostpointercapture', cancel); if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId) }
        const end = (e: PointerEvent) => { if (e.pointerId !== event.pointerId) return; stop(); root.style.paddingBlock = original; if (next !== (display.padding ?? 0)) onDisplay(selectedId, { ...display, padding: next }) }
        const cancel = (e?: PointerEvent) => { if (e && e.pointerId !== event.pointerId) return; stop(); root.style.paddingBlock = original }
        const escape = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() } }
        mount.ownerDocument.addEventListener('keydown', escape, true); button.addEventListener('lostpointercapture', cancel)
        mount.ownerDocument.addEventListener('pointermove', move); mount.ownerDocument.addEventListener('pointerup', end); mount.ownerDocument.addEventListener('pointercancel', cancel); cleanup.push(cancel)
      }
      const keyboard = (e: KeyboardEvent) => { if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); onDisplay(selectedId, { ...display, padding: SECTION_SPACING_STEPS[Math.min(SECTION_SPACING_STEPS.length - 1, Math.max(0, SECTION_SPACING_STEPS.findIndex((value) => value === snapSectionSpacing(display.padding ?? 0)) + (e.key === 'ArrowUp' ? 1 : -1)))] }) } }
      button.addEventListener('pointerdown', start); button.addEventListener('keydown', keyboard); section!.appendChild(button)
      cleanup.push(() => { button.removeEventListener('pointerdown', start); button.removeEventListener('keydown', keyboard); button.remove() })
    }
    // Named elements (data-el): every element a block names moves on its layout root's 12-column grid.
    const block = doc.content.find((item) => item.props.id === selectedId)
    const fields = (block ? config.components[block.type]?.fields : undefined) as Record<string, { label?: string }> | undefined
    const elementLabel = (name: string) => namedElementLabel(name, fields)
    for (const layoutRoot of root.querySelectorAll<HTMLElement>('[data-el-root]')) {
      cleanup.push(attachElementHandles({ section: section!, layoutRoot, placements: Object.fromEntries(Object.entries(display.placements ?? {}).filter(([key]) => isElementName(key))), align: display.elementAlign, label: elementLabel, focusKey: layoutFocus, sectionId: selectedId, onPlace: (placements, align) => onDisplay(selectedId, { ...display, elementAlign: align, placements: { ...Object.fromEntries(Object.entries(display.placements ?? {}).filter(([key]) => !isElementName(key))), ...placements } }) }))
    }
    for (const grid of root.querySelectorAll<HTMLElement>(EDITABLE_GRIDS)) {
      if (grid.closest('[data-el-root]')) continue
      const children = Array.from(grid.children).filter((node): node is HTMLElement => node.nodeType === 1 && node.namespaceURI === 'http://www.w3.org/1999/xhtml' && !node.classList.contains('we-layout-handles') && !['STYLE', 'SCRIPT', 'LINK'].includes(node.tagName))
      if (children.length < 1) continue
      const originalGridStyle = grid.style.gridTemplateColumns
      const originalGridPosition = grid.style.position
      cleanup.push(() => { grid.style.position = originalGridPosition })
      cleanup.push(() => { grid.style.gridTemplateColumns = originalGridStyle })
      for (const child of children) {
        const path: number[] = []
        let current: HTMLElement | null = child
        while (current && current !== root) { const parent: HTMLElement | null = current.parentElement; if (!parent) break; path.unshift(Array.from(parent.children).indexOf(current)); current = parent }
        const key = path.join('.')
        const controls = mount.ownerDocument.createElement('div')
        controls.className = 'we-layout-handles'
        controls.dataset.active = String(!!textTarget && child.contains(textTarget.node) && textTarget.node.closest(EDITABLE_GRIDS) === grid)
        const activate = (event?: Event) => { if (event && (event.target as HTMLElement).closest(EDITABLE_GRIDS) !== grid) return; root.querySelectorAll<HTMLElement>('.we-layout-handles').forEach((node) => { node.dataset.active = String(node === controls) }) }
        child.addEventListener('click', activate); cleanup.push(() => child.removeEventListener('click', activate))
        const originalStyle = { position: child.style.position, column: child.style.gridColumn, row: child.style.gridRow, height: child.style.height, minHeight: child.style.minHeight }
        cleanup.push(() => { child.style.position = originalStyle.position; child.style.gridColumn = originalStyle.column; child.style.gridRow = originalStyle.row; child.style.height = originalStyle.height; child.style.minHeight = originalStyle.minHeight })
        child.dataset.layoutElement = 'true'
        cleanup.push(() => { delete child.dataset.layoutElement })
        child.style.position ||= 'relative'
        for (const resize of [false, true]) {
          const button = mount.ownerDocument.createElement('button')
          button.type = 'button'; button.className = resize ? 'we-resize-handle' : 'we-move-handle'
          button.setAttribute('aria-label', resize ? 'Resize element width and height' : 'Move element on grid')
          button.textContent = resize ? '↘' : '⠿'
          const focusKey = `${selectedId}:${key}:${resize}`
          cleanup.push(() => { if (mount.ownerDocument.activeElement === button) layoutFocus.current = focusKey })
          button.title = resize ? 'Resize: arrow keys adjust width or height' : 'Move: arrow keys adjust column or row'
          const keyboard = (event: KeyboardEvent) => {
            if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(event.key)) return
            event.preventDefault(); event.stopPropagation(); activate()
            const bounds = grid.getBoundingClientRect()
            const gap = parseFloat(mount.ownerDocument.defaultView!.getComputedStyle(grid).columnGap) || 0
            const unit = Math.max(1, (bounds.width + gap) / 12)
            const baseline: NonNullable<SectionDisplay['placements']> = { ...display.placements }
            const rows: { top: number; bottom: number }[] = []
            for (const sibling of [...children].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)) {
              const rect = sibling.getBoundingClientRect()
              let row = rows.findIndex((band) => rect.top < band.bottom - 1 && rect.bottom > band.top + 1)
              if (row < 0) { row = rows.length; rows.push({ top: rect.top, bottom: rect.bottom }) }
              else rows[row].bottom = Math.max(rows[row].bottom, rect.bottom)
              const path: number[] = []; let current: HTMLElement | null = sibling
              while (current && current !== root) { const parent: HTMLElement | null = current.parentElement; if (!parent) break; path.unshift(Array.from(parent.children).indexOf(current)); current = parent }
              const column = Math.min(12, Math.max(1, Math.round((rect.left - bounds.left) / unit) + 1))
              baseline[path.join('.')] ??= { column, span: Math.min(13 - column, Math.max(1, Math.round((rect.width + gap) / unit))), row: row + 1 }
            }
            const initial = baseline[key]
            const dx = event.key === 'ArrowLeft' ? -unit : event.key === 'ArrowRight' ? unit : 0
            const rowStep = Math.max(48, child.getBoundingClientRect().height + gap)
            const dy = (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0) * (resize ? 8 : rowStep)
            const next = dragElementPlacement(initial, dx, dy, unit, rowStep, resize, initial.height ?? child.getBoundingClientRect().height)
            if (JSON.stringify(next) !== JSON.stringify(initial)) onDisplay(selectedId, { ...display, placements: placeElementWithoutOverlap(baseline, key, next) })
          }
          button.addEventListener('keydown', keyboard)
          cleanup.push(() => button.removeEventListener('keydown', keyboard))
          const down = (event: PointerEvent) => {
            const target = event.target as HTMLElement
            if (event.button !== 0 || event.isPrimary === false || (!resize && event.currentTarget === child && ((!target.matches('img,video,picture') && target.closest('[contenteditable=true],p,h1,h2,h3,h4,h5,h6,blockquote,span,a,input,textarea,select,button')) || target.closest(EDITABLE_GRIDS) !== grid))) return
            activate()
            event.preventDefault(); event.stopPropagation()
            button.focus({ preventScroll: true }); button.setPointerCapture(event.pointerId)
            const bounds = grid.getBoundingClientRect()
            const gap = parseFloat(mount.ownerDocument.defaultView!.getComputedStyle(grid).columnGap) || 0
            const unit = Math.max(1, (bounds.width + gap) / 12)
            const initialHeight = child.getBoundingClientRect().height
            const rowStep = Math.max(48, child.getBoundingClientRect().height + gap)
            const baseline: NonNullable<SectionDisplay['placements']> = { ...display.placements }
            const siblingStyles = children.map((node) => ({ node, column: node.style.gridColumn, row: node.style.gridRow, height: node.style.height, minHeight: node.style.minHeight }))
            const siblingPlacements: { node: HTMLElement; placement: NonNullable<SectionDisplay['placements']>[string] }[] = []
            const rows: { top: number; bottom: number }[] = []
            const siblingRows = new Map<HTMLElement, number>()
            for (const sibling of [...children].sort((a, b) => a.getBoundingClientRect().top - b.getBoundingClientRect().top)) {
              const rect = sibling.getBoundingClientRect()
              let row = rows.findIndex((band) => rect.top < band.bottom - 1 && rect.bottom > band.top + 1)
              if (row < 0) { row = rows.length; rows.push({ top: rect.top, bottom: rect.bottom }) }
              else rows[row].bottom = Math.max(rows[row].bottom, rect.bottom)
              siblingRows.set(sibling, row + 1)
            }
            for (const sibling of children) {
              const siblingPath: number[] = []
              let current: HTMLElement | null = sibling
              while (current && current !== root) { const parent: HTMLElement | null = current.parentElement; if (!parent) break; siblingPath.unshift(Array.from(parent.children).indexOf(current)); current = parent }
              const siblingKey = siblingPath.join('.'), rect = sibling.getBoundingClientRect()
              const column = Math.min(12, Math.max(1, Math.round((rect.left - bounds.left) / unit) + 1))
              const placement = baseline[siblingKey] ?? { column, span: Math.min(13 - column, Math.max(1, Math.round((rect.width + gap) / unit))), row: siblingRows.get(sibling) ?? 1 }
              baseline[siblingKey] = placement
              siblingPlacements.push({ node: sibling, placement })
            }
            const initial = baseline[key]
            let next = initial
            let resolved = baseline
            let changed = false
            const move = (e: PointerEvent) => {
              if (e.pointerId !== event.pointerId) return
              if (!changed && Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) < 4) return
              if (!changed) for (const { node, placement } of siblingPlacements) { node.style.gridColumn = `${placement.column} / span ${placement.span}`; node.style.gridRow = String(placement.row) }
              changed = true
              section!.dataset.manipulating = 'true'
              grid.dataset.manipulating = 'true'
              next = dragElementPlacement(initial, e.clientX - event.clientX, e.clientY - event.clientY, unit, rowStep, resize, initial.height ?? initialHeight)
              resolved = placeElementWithoutOverlap(baseline, key, next)
              for (const { node } of siblingPlacements) {
                const siblingPath: number[] = []; let current: HTMLElement | null = node
                while (current && current !== root) { const parent: HTMLElement | null = current.parentElement; if (!parent) break; siblingPath.unshift(Array.from(parent.children).indexOf(current)); current = parent }
                const placement = resolved[siblingPath.join('.')]
                node.style.gridColumn = `${placement.column} / span ${placement.span}`; node.style.gridRow = String(placement.row)
              }
              grid.style.gridTemplateColumns = 'repeat(12,minmax(0,1fr))'
              const placed = resolved[key]
              child.style.gridColumn = `${placed.column} / span ${placed.span}`; child.style.gridRow = String(placed.row)
              if (typeof placed.height === 'number') {
                if (child.matches('p,h1,h2,h3,h4,h5,h6,li,blockquote') || child.querySelector('p,h1,h2,h3,h4,h5,h6,li,blockquote') || (!child.matches('img,video,picture') && !child.querySelector('img,video,picture'))) { child.style.minHeight = `${placed.height}px`; child.style.height = 'auto' }
                else child.style.height = `${placed.height}px`
              }
              if (controls.parentElement === grid) { controls.style.left = `${child.offsetLeft}px`; controls.style.top = `${child.offsetTop}px`; controls.style.width = `${child.offsetWidth}px`; controls.style.height = `${child.offsetHeight}px` }
            }
            const stop = () => { mount.ownerDocument.removeEventListener('pointermove', move); mount.ownerDocument.removeEventListener('pointerup', end); mount.ownerDocument.removeEventListener('pointercancel', cancel); mount.ownerDocument.removeEventListener('keydown', escape, true); button.removeEventListener('lostpointercapture', cancel); if (button.hasPointerCapture(event.pointerId)) button.releasePointerCapture(event.pointerId) }
            const end = (e: PointerEvent) => { if (e.pointerId !== event.pointerId) return; cancel(); if (changed && JSON.stringify(next) !== JSON.stringify(initial)) onDisplay(selectedId, { ...display, placements: resolved }) }
            const cancel = (e?: PointerEvent) => { if (e && e.pointerId !== event.pointerId) return; stop(); delete section!.dataset.manipulating; delete grid.dataset.manipulating; grid.style.gridTemplateColumns = originalGridStyle; for (const original of siblingStyles) { original.node.style.gridColumn = original.column; original.node.style.gridRow = original.row; original.node.style.height = original.height; original.node.style.minHeight = original.minHeight } if (controls.parentElement === grid) { controls.style.left = `${child.offsetLeft}px`; controls.style.top = `${child.offsetTop}px`; controls.style.width = `${child.offsetWidth}px`; controls.style.height = `${child.offsetHeight}px` } }
            const escape = (e: globalThis.KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); cancel() } }
            mount.ownerDocument.addEventListener('keydown', escape, true); button.addEventListener('lostpointercapture', cancel)
            mount.ownerDocument.addEventListener('pointermove', move); mount.ownerDocument.addEventListener('pointerup', end); mount.ownerDocument.addEventListener('pointercancel', cancel)
            cleanup.push(cancel)
          }
          button.addEventListener('pointerdown', down)
          if (!resize) child.addEventListener('pointerdown', down)
          controls.appendChild(button)
          if (layoutFocus.current === focusKey) { queueMicrotask(() => { if (button.isConnected) button.focus({ preventScroll: true }) }); layoutFocus.current = null }
          cleanup.push(() => { button.removeEventListener('pointerdown', down); if (!resize) child.removeEventListener('pointerdown', down) })
        }
        if (['IMG', 'VIDEO', 'HR'].includes(child.tagName)) {
          grid.style.position ||= 'relative'
          controls.style.inset = 'auto'; controls.style.left = `${child.offsetLeft}px`; controls.style.top = `${child.offsetTop}px`; controls.style.width = `${child.offsetWidth}px`; controls.style.height = `${child.offsetHeight}px`
          grid.appendChild(controls)
        } else child.appendChild(controls)
        cleanup.push(() => controls.remove())
      }
    }
    return () => cleanup.forEach((fn) => fn())
  }, [mount, selectedId, preview, textTarget, doc, device, onDisplay, config])
  // Frequency: picking a section in Layers brings it into view on the canvas (editor.js select(id, scroll)).
  // A block picked inside a column scrolls its section; an element picked in the rail scrolls itself (below), not its section.
  useEffect(() => {
    if (!FQ_EDITOR || !mount || !selectedId) return
    const node = mount.querySelector<HTMLElement>(`.we-section[data-block-id=${JSON.stringify(sectionIdFor(latest.current.doc.content, selectedId) ?? selectedId)}]`)
    if (node && latest.current.selectedEl && findElement(node, latest.current.selectedEl)) return
    node?.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' })
  }, [mount, selectedId])
  // The theme skin sheet (LIVE-3070). SiteSkinStyle reuses a sheet the server wrote into the page, but this
  // frame is drawn in the browser only, so there is none: the editor loads the sheet itself, in a lazy chunk
  // so no public page carries it, and hands it to SiteChrome.
  const leather = theme === 'AidenTyack' || theme === 'Craftsman'
  const skin: ComponentProps<typeof SiteChrome>['skin'] = leather
    ? { theme: theme === 'AidenTyack' ? 'aiden-tyack' : 'craftsman', season: mensworkSeason(new Date()), register, family: aidenTyackScheme(brandAccent) }
    : theme === 'Menswork' ? { theme: 'menswork', season: mensworkSeason(new Date()) } : theme === 'Wildheart' ? { theme: 'wildheart', season: seasonOf(new Date()) } : theme === 'Network' ? { theme: 'network', season: mensworkSeason(new Date()), scheme: networkScheme(brandAccent) } : theme === 'Temple' ? { theme: 'temple', season: mensworkSeason(new Date()) } : theme === 'Midnight' ? { theme: 'midnight', season: mensworkSeason(new Date()) } : theme === 'Designer' ? { theme: 'designer', season: mensworkSeason(new Date()) } : theme === 'FreeHuman' ? { theme: 'free-human', season: mensworkSeason(new Date()) } : theme === 'NewWorld' ? { theme: 'new-world', season: mensworkSeason(new Date()), register, dials } : theme === 'Services' ? { theme: 'services', season: mensworkSeason(new Date()), register, dials } : theme === 'TempleKit' ? { theme: 'temple-kit', season: mensworkSeason(new Date()) } : theme === 'NetworkKit' ? { theme: 'network-kit', season: mensworkSeason(new Date()), scheme: networkKitScheme(brandAccent) } : theme === 'Travel' ? { theme: 'travel', season: mensworkSeason(new Date()), register, travel: travelChromeOf(doc) } : theme === 'Shear' ? { theme: 'shear', season: mensworkSeason(new Date()), register, family: shearScheme(brandAccent) } : theme === 'Boutique' ? { theme: 'boutique', season: mensworkSeason(new Date()), register, family: boutiqueScheme(brandAccent) } : theme === 'CoWork' ? { theme: 'cowork', season: mensworkSeason(new Date()), register, family: coworkScheme(brandAccent) } : null
  const [skinSheet, setSkinSheet] = useState('')
  const skinName = skin?.theme
  useEffect(() => {
    let current = true
    if (danielTyackPreview && theme === 'DanielTyack') {
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('daniel-tyack') ?? '') })
    } else if (theme === 'Meld') {
      // The private Meld skin (LIVE-3381): native blocks in cream, clay and sea, scoped to this canvas root.
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('meld') ?? '') })
    } else if (theme === 'HeartsOnFire') {
      // The private Hearts on Fire skin: native blocks in charcoal, teal and the season, scoped to this canvas root.
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('hearts-on-fire') ?? '') })
    } else if (theme === 'CelestialTable') {
      // The private Celestial Table skin: native blocks in parchment, gilt and the season's accent, scoped to this canvas root.
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('celestial-table') ?? '') })
    } else if (theme === 'Celestial') {
      // Celestial, the public twin of The Celestial Table: the same native blocks in parchment and gilt, scoped to this canvas root.
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('celestial') ?? '') })
    } else if (theme === 'CopperArmory') {
      // The private Conscious Copper Armory skin (LIVE-3170): native blocks in the forge, scoped to this canvas root.
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('copper-armory') ?? '') })
    } else if (theme === 'Alloy') {
      // Alloy, the forge's public twin: native blocks in the forge, scoped to this canvas root.
      void import('../site-skin-css').then(({ privateEditorSkinCss }) => { if (current) setSkinSheet(privateEditorSkinCss('alloy') ?? '') })
    } else {
      void import('../site-skin-css').then(({ siteSkinCss }) => { if (current) setSkinSheet(siteSkinCss(skinName, { corners: look.corners, spacing: look.spacing, header: look.header })) })
    }
    return () => { current = false }
  }, [skinName, theme, danielTyackPreview, look.corners, look.spacing, look.header])
  // A real iframe viewport, not a div at a pretend width. One React tree through
  // a portal; events remain local and no document is passed through postMessage.
  const attach = useCallback(() => {
    const document = frame.current?.contentDocument
    if (!document?.body || !document.documentElement || !document.head) return
    document.documentElement.setAttribute('class', window.document.documentElement.className)
    document.body.setAttribute('class', window.document.body.className)
    if (!document.documentElement.hasAttribute('data-website-styles-loaded')) {
      for (const node of window.document.head.querySelectorAll('link[rel=stylesheet],style')) document.head.appendChild(node.cloneNode(true))
      document.documentElement.setAttribute('data-website-styles-loaded', 'true')
    }
    // The theme faces (Network, Wildheart, Temple) are registered on the editor root, not on <html>: read them there.
    const computed = getComputedStyle(frame.current?.closest<HTMLElement>('[data-editor-root]') ?? window.document.documentElement)
    // Under Frequency the section chrome (FQ_CANVAS_CSS) reads the design's --fq-* tokens, which live on the
    // editor's own <html> (scoped to data-design) and so have to be carried into the frame like the fonts.
    for (const key of Array.from(computed)) if (key.startsWith('--font-') || (FQ_EDITOR && key.startsWith('--fq-'))) document.documentElement.style.setProperty(key, computed.getPropertyValue(key))
    setMount(document.body)
  }, [])
  useEffect(() => {
    const iframe = frame.current
    if (!iframe) return
    iframe.addEventListener('load', attach)
    // A complete body can exist while readyState is still loading. Mount now;
    // native load mounts again if the browser replaces its initial document.
    attach()
    let attempts = 0
    const retry = window.setInterval(() => {
      attach()
      if (iframe.contentDocument?.readyState === 'complete' || ++attempts >= 20) window.clearInterval(retry)
    }, 50)
    return () => { iframe.removeEventListener('load', attach); window.clearInterval(retry) }
  }, [attach])
  // The stage zoom scales the page inside the frame, so the frame keeps its width and the site its breakpoints.
  useEffect(() => {
    const root = mount?.ownerDocument.documentElement
    if (root) root.style.zoom = zoom === 100 ? '' : String(zoom / 100)
  }, [mount, zoom])
  // Layers → canvas: a section picked in the rail (or added, or moved) scrolls into view when it is off screen.
  useEffect(() => {
    if (!mount || !selectedId) return
    const section = mount.querySelector<HTMLElement>(`.we-section[data-block-id="${CSS.escape(sectionIdFor(latest.current.doc.content, selectedId) ?? selectedId)}"]`)
    const view = mount.ownerDocument.defaultView
    if (!section || !view || (latest.current.selectedEl && findElement(section, latest.current.selectedEl))) return
    const box = section.getBoundingClientRect()
    if (box.top >= 0 && box.top < view.innerHeight * 0.6) return
    const smooth = !view.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    view.scrollTo({ top: Math.max(0, box.top + view.scrollY - 24), behavior: smooth ? 'smooth' : 'auto' })
  }, [mount, selectedId])
  // Layers per element (LIVE-2678). Rail → canvas: the picked element is lit, its move handles wake, and it scrolls into view
  // when the rail picked it and it is off screen. A click on the canvas already shows the element, so that pick never scrolls.
  const revealed = useRef(revealEl)
  useEffect(() => {
    if (!mount) return
    for (const node of mount.querySelectorAll<HTMLElement>('[data-site-el-selected=true]')) node.removeAttribute('data-site-el-selected')
    if (!selectedId || !selectedEl || preview) return
    const section = mount.querySelector<HTMLElement>(`.we-section[data-block-id="${CSS.escape(selectedId)}"]`)
    const node = section && findElement(section, selectedEl)
    if (!section || !node) return
    node.setAttribute('data-site-el-selected', 'true')
    const handles = node.querySelector<HTMLElement>(':scope > .we-layout-handles')
    if (handles) for (const other of section.querySelectorAll<HTMLElement>('.we-layout-handles')) other.dataset.active = String(other === handles)
    if (revealed.current === revealEl) return
    revealed.current = revealEl
    const view = mount.ownerDocument.defaultView
    const box = node.getBoundingClientRect()
    if (!view || (box.top >= 0 && box.bottom <= view.innerHeight)) return
    node.scrollIntoView?.({ block: box.height > view.innerHeight * 0.8 ? 'start' : 'center', behavior: view.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [mount, selectedId, selectedEl, revealEl, preview, doc, device, textTarget])
  // Canvas → rail: the selected section reports the elements it draws, so the rail lists them under its row.
  useEffect(() => {
    const report = latest.current.onElements
    if (!mount || !report || !selectedId || (kitHost && isKitSectionKey(selectedId))) return
    const section = mount.querySelector<HTMLElement>(`.we-section[data-block-id="${CSS.escape(selectedId)}"]`)
    const block = doc.content.find((item) => item.props.id === selectedId)
    const fields = (block ? config.components[block.type]?.fields : undefined) as Record<string, { label?: string }> | undefined
    report(selectedId, section ? sectionElements(section.querySelector('.site-doc-section') ?? section, fields) : [])
  }, [mount, selectedId, doc, device, theme, config, kitHost])
  // Inspector → canvas: light every line the focused field draws, and bring the first into view.
  const focusKey = focusField ? JSON.stringify(focusField) : ''
  useEffect(() => {
    if (!mount) return
    for (const node of mount.querySelectorAll<HTMLElement>('[data-site-field-focus=true]')) node.removeAttribute('data-site-field-focus')
    if (!focusField) return
    const block = doc.content.find((b) => b.props.id === focusField.blockId)
    const section = mount.querySelector<HTMLElement>(`.we-section[data-block-id="${CSS.escape(focusField.blockId)}"]`)
    if (!block || !section) return
    const targets = new Set(fieldTextTargets(bindSlots(block.props, readSlots(metadata?.space)), focusField.field, focusField.path))
    if (!targets.size) return
    const lit: HTMLElement[] = []
    for (const node of section.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6,p,blockquote,figcaption,li,dt,dd,a,button,label,summary,span,small,strong,em,b')) {
      if (node.closest('.we-micro,.we-section-label,.we-layout-handles,.we-insert') || lit.some((done) => done.contains(node))) continue
      if (targets.has(inlineTextValue(renderedText(node)))) { node.setAttribute('data-site-field-focus', 'true'); lit.push(node) }
    }
    lit[0]?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- re-light per focused field and per edit
  }, [focusKey, doc, mount])
  function renderedText(node: HTMLElement): string {
    const copy = node.cloneNode(true) as HTMLElement
    for (const decoration of copy.querySelectorAll('[aria-hidden=true],.we-layout-handles,.we-spacing-handle,svg,style,script')) decoration.remove()
    const text = copy.textContent ?? ''
    return node.matches('.mw-strip-end') && text.trimEnd().endsWith('→') ? text.trimEnd().slice(0, -1).trimEnd() : text
  }
  function editText(event: MouseEvent<HTMLElement>, stored: ContentItem): boolean {
    // Match and edit the words the owner SEES: a kit's `{{story|...}}` token is resolved first (lib/spaces/content-slots.ts),
    // so a click finds its field, and typing over the line saves the typed words in place of the token.
    const block: ContentItem = { ...stored, props: bindSlots(stored.props, readSlots(metadata?.space)) }
    if (preview || editing.current || (event.target as HTMLElement).closest('.we-micro,.we-section-label,.we-pin,.we-tag,.we-layout-handles,.we-spacing-handle')) return false
    const schema = config.components[block.type]?.fields ?? {}
    const fields = { ...schema }
    if (block.type === 'SpaceOfferings' && Array.isArray(metadata?.space?.profile?.offerings) && metadata.space.profile.offerings.length > 0) {
      delete fields.items
      if ((event.target as HTMLElement).closest('.grid')) return false
    }
    if (block.type === 'FeatureGrid' && ['offerings','events','memberships','tickets'].includes(String(block.props.source))) {
      delete fields.items
      if ((event.target as HTMLElement).closest('.mw-grid,.grid,.hs-cards')) return false
    }
    const aliasFields: Record<string, [string, string]> = { Heading: ['title', 'text'], DisplayHeading: ['text', 'title'], Text: ['body', 'text'], Prose: ['text', 'body'] }
    const alias = aliasFields[block.type]
    if (alias && typeof block.props[alias[0]] !== 'string' && typeof block.props[alias[1]] === 'string') fields[alias[1]] = { type: 'textarea' }
    const variants = block.type === 'EditorialSection' ? ['lead', 'prose', 'faq', 'stats'] : block.type === 'Zigzag' ? ['lead', 'list', 'quote'] : null
    if (variants && typeof block.props.body === 'string' && !variants.includes(block.props.body)) fields.body = { type: 'textarea' }
    const region = (event.target as HTMLElement).closest('.site-doc-section')
    const leaf = (event.target as HTMLElement).closest<HTMLElement>('span,small')
    let target: HTMLElement | null = leaf?.matches('.mw-display,.mw-label,.mw-kicker,.hs-kicker,.hs-label') ? leaf : (event.target as HTMLElement).closest<HTMLElement>('h1,h2,h3,h4,h5,h6,p,blockquote,figcaption,li,dt,dd,a,button,label,summary') ?? leaf
    let match: InlineTextMatch | null = null
    while (target && target !== region) {
      if (target.matches('h1,h2,h3,h4,h5,h6,p,blockquote,figcaption,li,dt,dd,a,button,label,summary,span,small,strong,em') && !target.querySelector('h1,h2,h3,h4,h5,h6,p,li,button,input,textarea,select')) {
        const plain = renderedText(target)
        const siblings = Array.from(region?.querySelectorAll<HTMLElement>(target.tagName) ?? [target]).filter((node) => node.className === target!.className && inlineTextValue(renderedText(node)) === inlineTextValue(plain))
        const preferred = target.matches('h1,h2,h3,h4,h5,h6,dt') ? ['title','headline','heading','text'] : target.matches('a,button') ? ['ctaLabel','label','linkLabel','text','title'] : ['lead','body','text','description','caption','kicker']
        const ordered = Object.fromEntries(Object.entries(fields).sort(([a], [b]) => (preferred.includes(a) ? preferred.indexOf(a) : 100) - (preferred.includes(b) ? preferred.indexOf(b) : 100)))
        match = findInlineTextMatch(block.props, ordered, plain, Math.max(0, siblings.indexOf(target)), target.matches('h1,h2,h3,h4,h5,h6,dt') ? 'heading' : target.matches('a,button,summary') ? 'label' : 'body')
        if (match) break
      }
      target = target.parentElement
    }
    if (!target || !match) {
      for (const [field, definition] of Object.entries(schema)) if (definition.type === 'slot' && Array.isArray(block.props[field])) for (const child of block.props[field] as ContentItem[]) if (editText(event, child)) return true
      return false
    }
    const node = target, matched = match
    const rich = node.matches('h1,h2,h3,h4,h5,h6,p,blockquote')
    selectedTextNode.current?.removeAttribute('data-site-text-selected')
    selectedTextNode.current = node
    node.setAttribute('data-site-text-selected', 'true')
    node.tabIndex = 0
    setTextTarget({ id: block.props.id!, field: matched.field, node, editing: false, rich })
    onTextSelect?.({ blockId: block.props.id!, field: matched.field, path: matched.path ?? [], value: inlineFieldValue(block.props, matched) })
    event.stopPropagation()
    const begin = () => {
      if (editing.current || !node.isConnected) return
      editing.current = node
      setTextTarget({ id: block.props.id!, field: matched.field, node, editing: true, rich })
      const original = inlineFieldValue(block.props, matched)
      const originalHTML = node.innerHTML
      let canceled = false
      const selection = node.ownerDocument.getSelection()
      const range = selection?.rangeCount && node.contains(selection.anchorNode) && node.contains(selection.focusNode) ? selection.getRangeAt(0).cloneRange() : null
      node.contentEditable = 'true'; node.focus({ preventScroll: true })
      if (range && selection) { selection.removeAllRanges(); selection.addRange(range) }
      const end = () => {
        node.contentEditable = 'false'; editing.current = null; beginSelectedEdit.current = null; setTextTarget(null); onTextSelect?.(null)
        node.removeAttribute('data-site-text-selected')
        node.removeEventListener('keydown', key)
        const edited = !rich ? renderedText(node) : /<[^>]+>/.test(original) ? sanitizeInlineHtml(node.innerHTML) : inlineMarkdown(node)
        if (!canceled && node.innerHTML !== originalHTML && replaceInlineTextSegment(original, matched, edited) !== original) onEdit(block.props.id!, matched.field, replaceInlineField(block.props, matched, edited))
      }
      const key = (e: KeyboardEvent) => {
        if (e.key === 'Escape') { canceled = true; node.innerHTML = originalHTML; node.blur() }
        if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); node.blur() }
      }
      node.addEventListener('keydown', key)
      node.addEventListener('blur', end, { once: true })
    }
    beginSelectedEdit.current = begin
    if (event.detail >= 2) begin()
    else node.focus({ preventScroll: true })
    return true
  }
  const wrap = preview ? undefined : (node: ReactNode, indexes: number[]) => {
    const block = doc.content[indexes[0]]
    const id = block.props.id!
    const selected = id === selectedId
    const textSelectedHere = !!textTarget && textTarget.node.closest('.we-section')?.getAttribute('data-block-id') === id
    const label = String(config.components[block.type]?.label || block.type).replace(/\*/g, '')
    const hiddenHere = sectionDeviceLayout(doc, id, device).hidden ?? false
    const pins = comments.filter((c) => indexes.some((i) => doc.content[i].props.id === c.blockId) && !c.resolved)
    return <div key={id}>
      <div className="we-ins"><button className="we-insert" type="button" aria-label={`Insert section before ${label}`} onClick={() => onInsert(indexes[0])}>+ Add section</button></div>
      <section className="we-section" data-selected={selected} data-hidden={sectionDeviceLayout(doc, id, device).hidden ?? false} data-block-id={id} tabIndex={0} aria-label={label}
        onDragOver={(e) => { if (draggingSections.current.length && !draggingSections.current.includes(id)) { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; e.currentTarget.dataset.dropTarget = 'true' } }}
        onDragLeave={(e) => { e.currentTarget.dataset.dropTarget = 'false' }}
        onDrop={(e) => { e.preventDefault(); e.stopPropagation(); e.currentTarget.dataset.dropTarget = 'false'; if (draggingSections.current.length && !draggingSections.current.includes(id)) onReorder?.(draggingSections.current, id); draggingSections.current = [] }}
        onPointerMove={(e) => {
          if (!onCursor || Date.now() - cursorReportedAt.current < 100) return
          cursorReportedAt.current = Date.now()
          const bounds = e.currentTarget.getBoundingClientRect()
          onCursor({ pageSlug, blockId: id, x: Math.min(1, Math.max(0, (e.clientX - bounds.left) / Math.max(1, bounds.width))), y: Math.min(1, Math.max(0, (e.clientY - bounds.top) / Math.max(1, bounds.height))) })
        }}
        onPointerLeave={() => onCursor?.(null)}
        onClick={(e) => { if (e.shiftKey && onCommentPin) { e.preventDefault(); const bounds = e.currentTarget.getBoundingClientRect(); onSelect(id); onCommentPin(id, { x: Math.min(1, Math.max(0, (e.clientX - bounds.left) / Math.max(1, bounds.width))), y: Math.min(1, Math.max(0, (e.clientY - bounds.top) / Math.max(1, bounds.height))) }); return } if ((e.target as HTMLElement).closest('a,button')) e.preventDefault(); onSelect(id); onElementSelect?.(id, elementAt(e.target, e.currentTarget)); if (onImage && !preview && (e.target as HTMLElement).tagName === 'IMG') { onImage(id, (e.target as HTMLImageElement).getAttribute('src') ?? ''); return } let picked = false; for (const index of indexes) if (editText(e, doc.content[index])) { picked = true; break } if (!picked && !editing.current) { selectedTextNode.current?.removeAttribute('data-site-text-selected'); selectedTextNode.current = null; beginSelectedEdit.current = null; setTextTarget(null); onTextSelect?.(null) } }}
        onKeyDown={(e) => { if ((e.target as HTMLElement).isContentEditable) return; if (textTarget && (e.target === textTarget.node || textTarget.node.contains(e.target as Node)) && (e.key === 'Enter' || (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey))) { beginSelectedEdit.current?.(); if (e.key === 'Enter') e.preventDefault(); return } if (e.key === 'Enter') onSelect(id); if (e.altKey && ['ArrowUp', 'ArrowDown'].includes(e.key)) { e.preventDefault(); onAction(id, e.key === 'ArrowUp' ? 'up' : 'down') } }}>
        <button type="button" className="we-section-label" aria-label={`Drag ${label} to reorder sections`} draggable={!!onReorder} onClick={(e) => { e.stopPropagation(); onSelect(id) }} onDragStart={(e) => { draggingSections.current = indexes.map((index) => doc.content[index].props.id!); e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', label) }} onDragEnd={() => { draggingSections.current = []; for (const target of mount?.querySelectorAll<HTMLElement>('[data-drop-target=true]') ?? []) target.dataset.dropTarget = 'false' }}>{FQ_EDITOR ? <><FqIcon name={editorBlockMeta(config, block.type).icon} />{config.components[block.type]?.label ?? block.type}</> : <><SectionIcon type={block.type} size={14} />{label}</>}{hiddenHere && ` · Hidden on ${device}`}</button>
        {FQ_EDITOR && selected && !textSelectedHere && (() => { const hideName = hiddenHere ? `Show on ${device}` : `Hide on ${device}`; return <div className="we-micro" role="toolbar" aria-label={`${label} section controls`} onClick={(e) => e.stopPropagation()}>
          <button type="button" title="Move up" aria-label="Move up" disabled={indexes[0] === 0} onClick={() => onAction(id, 'up')}><FqIcon name="arrow-up" /></button>
          <button type="button" title="Move down" aria-label="Move down" disabled={indexes.at(-1) === doc.content.length - 1} onClick={() => onAction(id, 'down')}><FqIcon name="arrow-down" /></button>
          <button type="button" title="Duplicate" aria-label="Duplicate" onClick={() => onAction(id, 'copy')}><FqIcon name="copy" /></button>
          <span className="we-micro-div" aria-hidden />
          <button type="button" title="Comment" aria-label="Comment" onClick={() => onCommentPin ? onCommentPin(id, { x: .5, y: .5 }) : onAction(id, 'comment')}><FqIcon name="message" /></button>
          {(onVisibility || onDisplay) && <button type="button" title={hideName} aria-label={hideName} aria-pressed={hiddenHere} onClick={() => onVisibility ? onVisibility(id, hiddenHere) : onDisplay?.(id, { ...sectionDeviceLayout(doc, id, device), hidden: !hiddenHere })}><FqIcon name={hiddenHere ? 'eye-off' : 'eye'} /></button>}
          <button type="button" title="Delete" aria-label="Delete" onClick={() => onAction(id, 'delete')}><FqIcon name="trash" /></button>
        </div> })()}
        {!FQ_EDITOR && selected && !textSelectedHere && <div className="we-micro" role="toolbar" aria-label={`${label} section controls`} onClick={(e) => e.stopPropagation()}>
          <button type="button" title="Move up" aria-label="Move up" disabled={indexes[0] === 0} onClick={() => onAction(id, 'up')}><ArrowUp size={15} /></button>
          <button type="button" title="Move down" aria-label="Move down" disabled={indexes.at(-1) === doc.content.length - 1} onClick={() => onAction(id, 'down')}><ArrowDown size={15} /></button>
          <button type="button" title="Duplicate" aria-label="Duplicate" onClick={() => onAction(id, 'copy')}><Copy size={15} /></button>
          <span className="we-micro-div" aria-hidden />
          <button type="button" title="Comment" aria-label="Comment" onClick={() => onCommentPin ? onCommentPin(id, { x: .5, y: .5 }) : onAction(id, 'comment')}><MessageSquare size={15} /></button>
          <button type="button" title={hiddenHere ? `Show on ${device}` : `Hide on ${device}`} aria-label={hiddenHere ? `Show on ${device}` : `Hide on ${device}`} aria-pressed={hiddenHere} onClick={() => onAction(id, 'hide')}>{hiddenHere ? <EyeOff size={15} /> : <Eye size={15} />}</button>
          <button type="button" title="Delete" aria-label="Delete" onClick={() => onAction(id, 'delete')}><Trash2 size={15} /></button>
        </div>}
        {selected && textSelectedHere && !!textTarget && <div className="we-micro" role="toolbar" aria-label="Text controls" onMouseDown={(e) => e.preventDefault()} onClick={(e) => e.stopPropagation()}>
          <button type="button" title="Bold" aria-label="Bold" disabled={!textTarget.rich} onClick={() => { beginSelectedEdit.current?.(); textTarget.node.ownerDocument.execCommand('bold') }}><Bold size={15} /></button>
          <button type="button" title="Italic" aria-label="Italic" disabled={!textTarget.rich} onClick={() => { beginSelectedEdit.current?.(); textTarget.node.ownerDocument.execCommand('italic') }}><Italic size={15} /></button>
          <button type="button" title="Align text" aria-label="Align text" onClick={() => { const node = textTarget.node; const value = sectionDeviceLayout(doc, id, device); const align = value.align === 'center' ? 'left' : 'center'; node.style.textAlign = align; onDisplay?.(id, { ...value, align }) }}><AlignLeft size={15} /></button>
          <button type="button" title="Link" aria-label="Link" disabled={!textTarget.rich} onClick={async () => { beginSelectedEdit.current?.(); const url = await askText('Link URL'); const href = safeUrl(url); if (href) textTarget.node.ownerDocument.execCommand('createLink', false, href) }}><Link size={15} /></button>
          <details className="we-typography"><summary role="button" title="Typography" aria-label="Typography"><Type size={15} /></summary><div className="we-typography-panel">
            <span>Applies to section {/^H[1-6]$/.test(textTarget.node.tagName) ? 'headings' : 'body text'}</span><span>Typeface</span><div role="group" aria-label="Text typeface">{(['display','body','mono'] as const).map((font) => <button type="button" key={font} title={`Theme ${font}`} aria-label={`Theme ${font} typeface`} onClick={() => onDisplay?.(id, { ...sectionDeviceLayout(doc, id, device), [/^H[1-6]$/.test(textTarget.node.tagName) ? 'textFont' : 'bodyFont']: font })}>{font}</button>)}</div>
            <span>Text size</span><div role="group" aria-label="Inline text size" style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)' }}>{[0,16,20,24,32,40,48,56,64,80,96,120].map((size) => <button type="button" key={size} aria-label={size ? `${size} pixels` : 'Theme size'} onClick={() => onDisplay?.(id, { ...sectionDeviceLayout(doc, id, device), [/^H[1-6]$/.test(textTarget.node.tagName) ? 'textSize' : 'bodySize']: size })}>{size || 'Auto'}</button>)}</div><button type="button" aria-label="Done editing" onClick={() => { textTarget.node.blur(); if (!textTarget.editing) { textTarget.node.removeAttribute('data-site-text-selected'); setTextTarget(null) } }}>Done</button>
          </div></details>
        </div>}
        {tags?.[id] && !selected && <button type="button" className="we-tag" aria-label={`${label}: ${tags[id]}. Select it`} onClick={(e) => { e.stopPropagation(); onSelect(id) }}>{tags[id]}</button>}
        {node}
        {people.filter((person) => person.cursor?.pageSlug === pageSlug && person.cursor.blockId === id).map((person) => <div key={person.profileId} className="we-collaborator-cursor" aria-label={`${person.name} is editing this section`} style={{ left: `${Math.min(1, Math.max(0, person.cursor!.x)) * 100}%`, top: `${Math.min(1, Math.max(0, person.cursor!.y)) * 100}%` }}><span aria-hidden>↖</span><span>{person.name}</span></div>)}
        {pins.map((pin, index) => <button key={pin.id} className="we-pin" style={{ left: `${(pin.x ?? .88) * 100}%`, top: `${(pin.y ?? .25) * 100}%`, right: 'auto' }} type="button" aria-label={`Open comment ${index + 1} on ${label}`} onClick={(e) => { e.stopPropagation(); onSelect(pin.blockId); onAction(pin.blockId, 'comment') }}>{index + 1}</button>)}
      </section>
    </div>
  }
  return <iframe ref={frame} className={k('we-frame')} title={`${title}, ${device} website canvas`} srcDoc="<!doctype html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'></head><body></body></html>" sandbox="allow-same-origin" onLoad={attach}>
    {mount && createPortal(<div data-website-theme={theme} data-space-theme={spaceTheme} style={themeVars ?? websiteThemeVars(theme, brandAccent)} className="we-canvas-root" data-preview={preview || undefined} data-ca-metal={theme === 'Alloy' && alloyMetal(brandAccent) !== 'gold' ? alloyMetal(brandAccent) : undefined} data-parts={parts && !preview ? true : undefined} onDragStartCapture={(e) => { if (!preview && !(e.target as HTMLElement).closest?.('.we-section-label,[contenteditable=true]')) e.preventDefault() }} onClickCapture={(e) => { const anchor = (e.target as HTMLElement).closest('a'); if (!preview && onChromeSelect && (e.target as HTMLElement).closest('.hs-header,.hs-footer,.hs-footer-top')) { onChromeSelect((e.target as HTMLElement).closest('.hs-header') ? 'header' : 'footer'); onTextSelect?.(null) } if (!anchor) return; e.preventDefault(); if (preview) { const href = safeUrl(anchor.getAttribute('href')); if (href) window.open(new URL(href, leather ? window.location.origin : origin).href, '_blank', 'noopener,noreferrer') } }}>
      <style>{WEBSITE_TOKEN_CSS + CANVAS_CSS + (theme === 'Menswork' || theme === 'Wildheart' || theme === 'Network' || theme === 'Temple' ? '' : FREQUENCY_PAGE_CSS) + (theme !== 'Network' && docHasNetworkBlocks(doc) ? NETWORK_BLOCK_CSS : '') + (FQ_EDITOR ? FQ_CANVAS_CSS : '') + (parts ? PARTS_CSS : '') + (tags ? TAG_CSS : '')}</style>
      {copperArmoryPreview && theme === 'CopperArmory' ? <CopperArmorySitePreview siteBase={links.siteBase} pageSlug={pageSlug} onDocument={setKitFrame} /> : alloyPreview && theme === 'Alloy' ? <AlloySitePreview siteBase={links.siteBase} pageSlug={pageSlug} onDocument={setKitFrame} /> : danielTyackPreview && theme === 'DanielTyack' ? <>
        <style>{skinSheet}</style>
        <DanielTyackSitePreview pageSlug={pageSlug} />
      </> : <>
        {trySkin && <TryItOnSheet css={trySkin.css} themeId={trySkin.themeId} />}
        {!preview && onChromeSelect && <button className="we-chrome-edit" type="button" onClick={() => { onTextSelect?.(null); onChromeSelect('header') }}>Edit header</button>}
        <SiteChrome showBrandFooter={fullFooter} look={look} brandName={effectiveChrome.name} homeHref={siteHref(links.siteBase, 'home')} links={pageLinks} cta={resolveWebsiteChromeCta(chromeDraft, chrome?.cta ?? null, links.siteBase)} themeFonts={chrome?.themeFonts ?? true} logoUrl={logo} tagline={effectiveChrome.tagline} seasonNow={theme === 'Menswork' ? chrome?.seasonNow ?? null : theme === 'Wildheart' || theme === 'FreeHuman' ? { module: live.events[0]?.title ?? '', theme: null, next: live.events[0]?.startsAt ?? null } : null} admin={null} footer={leather ? chrome?.footer : undefined} skin={skin} skinCss={skinSheet}>
          <WebsiteDocument doc={doc} theme={theme} config={config} metadata={metadata} live={live} links={links} origin={origin} title={title} wrapSection={wrap} />
          {!preview && <div className="we-addend"><button className="we-insert" type="button" aria-label="Insert section at end of page" onClick={() => onInsert(doc.content.length)}>+ Add section</button></div>}
        </SiteChrome>
        {!preview && onChromeSelect && <button className="we-chrome-edit" type="button" onClick={() => { onTextSelect?.(null); onChromeSelect('footer') }}>Edit footer</button>}
      </>}
    </div>, mount)}
  </iframe>
}
