'use client'

/* eslint-disable @next/next/no-img-element -- website assets retain their original host and crop */

import { slugify, formatStamp } from '@/lib/utils'
import { Input, Textarea } from '@/components/ui/field'
import { useDialogFocusTrap } from '@/components/ui/use-dialog-focus-trap'
import { useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react'
import { ArrowRight, ChevronDown, ChevronLeft, Copy, Eye, FileText, Globe, Layers, Lock, MessageSquare, Minus, Monitor, PanelLeft, PanelRight, Palette, Plus, Radio, Redo2, Search, Settings2, Trash2, Smartphone, Tablet, Undo2, X } from 'lucide-react'
import type { Config, Data, Metadata } from '@/lib/page-editor/types'
import { addBlock, buildOutline, derivePickerGroups, findBlockDeep, moveBlockTo, nudgeBlock, removeBlockDeep, updateBlockPropsDeep, type OutlineNode } from '@/components/page-editor/mobile/data-ops'
import { websiteCoachingQuestions, type WebsiteCoachingPromptId } from '@/lib/sites/editor/coaching'
import { inlineFieldValue } from '@/lib/sites/editor/inline-edit'
import { flattenLayers, layerColumnTarget, layerSectionTarget, layerTabStop, planLayerKey, LAYER_KEYSHORTCUTS } from '@/lib/sites/editor/layer-focus'
import { layerDropAttrs, type LayerDropTarget } from '@/lib/sites/editor/layer-touch'
import type { SiteHasRows } from '@/lib/sites/site-functions'
import { useLayerTouchDrag } from '@/lib/builder/use-layer-touch-drag'
import { resetDocumentPlacements, sectionDeviceLayout } from '@/lib/sites/editor/layout'
import { pendingChangeLabels, publishChecks } from '@/lib/sites/editor/publish-checks'
import { packChangeLine, swapPackItems, type PackChange } from '@/lib/theme-packs/packs'
import { websiteThemeVars, WEBSITE_TOKEN_CSS } from '@/lib/sites/editor/theme'
import { WEBSITE_PAGE_TEMPLATES, websiteTemplateSections } from '@/lib/sites/editor/templates'
import { KitLibrary, starterKits } from './kit-library'
import { ThemeFirstPick, type FirstPickAccent } from './theme-first-pick'
import { NEW_WORLD_ACCENTS } from '@/lib/theme/new-world'
import { ThemeChanger } from './theme-changer'
import { UpdateLayouts } from './update-layouts'
import { upgradableCount } from '@/lib/blocks/roles/legacy-map'
import { TryItOnBar, legacyBlocksOn, useTryItOnSkin } from '../theme-preview-swap'
import { ThemeDraftsPanel } from './theme-drafts-panel'
import { THEME_DRAFT_NAME, activeThemeDraftId, addThemeDraft, draftDials, draftLook, liveThemeDraftId, removeThemeDraft, renameThemeDraft, switchThemeDraft, themeDrafts } from '@/lib/sites/editor/theme-drafts'
import type { KitChanges } from '@/lib/sites/kits/apply'
import type { KitApplyMode, KitNiche } from '@/lib/sites/kits/types'
import { editorBlockMeta, VERA_SUGGESTIONS } from '@/lib/sites/editor/block-meta'
import { addablePresets, addPanelTabs, infographicRow, type AddTab } from '@/lib/sites/editor/add-panel'
import { slotPanelModel } from '@/lib/sites/editor/slot-panel'
import { readSlots } from '@/lib/spaces/content-slots'
import { SlotsPanel } from './slots-panel'
import { duplicateWebsiteSection } from '@/lib/sites/editor/duplicate'
import { FqIcon, type FqEditorIconName, type FqIconName } from '@/components/frequency/icon'
import { WEBSITE_THEMES, WEBSITE_THEMES_LIVE, RESERVED_WEBSITE_SLUGS, validWebsiteSnapshot, resolveWebsiteBrand, updateSectionDisplay, setSectionVisibility, sectionVisibility, patchSectionBase, type WebsiteSnapshot, type WebsiteTheme, type WebsiteEditorState, type Device, type WebsitePresence, type SectionDisplay } from '@/lib/sites/editor/state'
import type { MwLive } from '@/lib/sites/menswork-data'
import { SITE_LOOK_OPTIONS, SITE_THEME_DEFS, themesForSpace, THEME_LOOK, servicesDials, siteDials, siteLook, siteLookOverrides, sitePageStyle, type SiteLookKey, type SiteStyle, type SiteThemeId } from '@/lib/theme/site-style'
import { ThemeControls } from './theme-controls'
import { TokenRequestPanel, type TokenRequestSend } from './token-request-panel'
import { themeAccents, themeEditor } from '@/lib/themes/editor-dials'
import { hasNewDials, type LookPreset } from '@/lib/theme/dials'
import { EDITOR_THEME_OF, siteCanvasVars, siteRenderStyle } from '@/lib/sites/site-render-style'
import { RevisionReview } from './revision-review'
import type { SiteLinkMap } from '@/lib/sites/house-theme'
import { LoomPicker } from '@/components/loom/loom-picker'
import dynamic from 'next/dynamic'
// The canvas loads on the client; until it does the stage says so instead of standing empty.
const noSubscribe = () => () => {}
const WebsiteCanvas = dynamic(() => import('./canvas').then((module) => module.WebsiteCanvas), { ssr: false, loading: () => <div className="we-canvas-loading" role="status">Loading your page…</div> })
// Vera's block coach (LIVE-4636): loaded only when the coach's switch hands the shell an onCoach, so the editor's
// bundle carries none of it while EDITOR_CANVAS is off.
const VeraBlockCoach = dynamic(() => import('@/components/builder/inspector/vera-block-coach').then((module) => module.VeraBlockCoach), { ssr: false })
const OwnThisThemeButton = dynamic(() => import('@/components/themes/own-this-theme-button').then((module) => module.OwnThisThemeButton), { ssr: false })
import type { FieldFocus } from '@/lib/sites/editor/field-sync'
import type { BlockCoaching } from '@/lib/ai/vera/block-coach'
import { WebsiteInspector, WebsiteChromeInspector } from './inspector'
import { KitSectionInspector } from './kit-section-inspector'
import { isKitSectionKey, kitSectionLabel } from '@/lib/sites/theme-sections'
import { SiteMenuEditor } from '@/components/spaces/site-menu-editor'
import { VeraDock, VeraLayoutProposal } from './vera-dock'
import { websiteVeraFacts, type WebsiteVeraFacts } from '@/lib/sites/editor/vera-guide'
import { veraImageFrom, veraScreenshotFrom } from '@/lib/sites/editor/vera-screenshot'
import { applyWebsiteVeraLayout, describeWebsiteVeraChange, parseWebsiteVeraLayout, websiteVeraBlockOptions, websiteVeraGhost, websiteVeraOutline, websiteVeraStylePatch, type WebsiteVeraChange, type WebsiteVeraSection, type WebsiteVeraStyleMenu } from '@/lib/sites/editor/vera-layout'
import { SectionIcon, sectionLine } from './section-icon'
import { elementFocus, sameElements, type LayerElement } from '@/lib/sites/editor/element-sync'
import { FQ_EDITOR, k, on } from './skin'
import './editor.css'
import '@/app/themes/active/kit-editor'
import '@/app/themes/active/editor-shell'

/** Where this device remembers that Vera's bar is put away. A store, not state, so the server render (always
 *  shown) and the first client render agree and the saved choice lands right after. If storage is blocked
 *  (a private window) the choice lasts for the page's life. */
const VERA_HIDDEN_KEY = 'fq.editor.vera-hidden'
let veraHiddenFallback = false
const veraListeners = new Set<() => void>()
function readVeraHidden(): boolean {
  try { return window.localStorage.getItem(VERA_HIDDEN_KEY) === '1' } catch { return veraHiddenFallback }
}
function writeVeraHidden(hidden: boolean) {
  veraHiddenFallback = hidden
  try { window.localStorage.setItem(VERA_HIDDEN_KEY, hidden ? '1' : '0') } catch {}
  veraListeners.forEach((l) => l())
}
function subscribeVeraHidden(listener: () => void) { veraListeners.add(listener); return () => { veraListeners.delete(listener) } }

type Panel = 'inspect' | 'comments' | 'seo' | 'header' | 'footer' | 'page' | 'content'
/** The Frequency inspector's tabs (the design's Content / Design / Advanced / Notes). Notes is the comments
 *  panel; the other three show the matching part of the same WebsiteInspector. */
type InspectorTab = 'content' | 'design' | 'advanced' | 'notes'
const INSPECTOR_TABS: { id: InspectorTab; label: string }[] = [{ id: 'content', label: 'Content' }, { id: 'design', label: 'Design' }, { id: 'advanced', label: 'Advanced' }, { id: 'notes', label: 'Notes' }]
type Tab = 'Pages' | 'Layers' | 'Add' | 'Theme' | 'Site'
type SaveResult = { ok: true; state: WebsiteEditorState } | { ok: false; error: string; conflict?: boolean }
export interface WebsiteEditorShellProps {
  host: string; brandName: string; logo?: string | null; brandAccent?: string | null; author: string
  initial: WebsiteEditorState; config: Config; metadata?: Metadata; live: MwLive; links: SiteLinkMap; origin: string
  onSave: (revision: number, draft: WebsiteSnapshot, publish: boolean, scheduledAt?: string | null) => Promise<SaveResult>
  onPresence?: (cursor: WebsitePresence['cursor']) => Promise<{ ok: true; people: WebsitePresence[] } | { ok: false; error: string }>
  onPropose?: (request: string, value: string) => Promise<{ ok: true; promptIds: WebsiteCoachingPromptId[] } | { ok: false; error: string }>
  /** Vera's layout proposals (LIVE-2097): structure and the theme's own styles (LIVE-2098), applied by the person to the draft. */
  onLayout?: (request: string, outline: WebsiteVeraSection[], styleMenu?: WebsiteVeraStyleMenu, facts?: WebsiteVeraFacts) => Promise<{ ok: true; changes: WebsiteVeraChange[]; refused: string[]; note: string } | { ok: false; error: string }>
  /** The site's global styles (ADR-1728), shared with Identity and branding, and their live save. */
  siteStyle?: SiteStyle
  /** The Space's slug: the editor offers the public themes plus the private ones assigned to it (PRIVATE_THEME_SITES). */
  spaceSlug?: string | null
  /** Public themes another Space bought outright (LIVE-4201); left out of this editor's theme pickers. */
  claimedThemes?: readonly string[]
  /** The Space's id: Own This Theme! (LIVE-4241) offers the picked theme's buyout to it. Absent, no offer is drawn. */
  spaceId?: string | null
  /** The website has never been saved or published: open on Pick your look (LIVE-2043). */
  firstOpen?: boolean
  /** The token-request path (PROG-E10, D-1): present only while it is open; the panel is not drawn without it. */
  onTokenRequest?: TokenRequestSend
  onStyle?: (patch: { theme?: SiteThemeId; look?: Partial<Record<SiteLookKey, string | null>>; pages?: Record<string, SiteThemeId | null> }) => Promise<{ ok: true; style: SiteStyle } | { ok: false; error: string }>
  /** The Space type's default accent (defaultAccentForType): what the live site paints when no brand accent is set. */
  defaultAccent?: string | null
  /** The `--font-*` classes of the theme faces the canvas may wear (Network, Wildheart, Temple), set on the editor root so
   *  the canvas frame copies them; the editor's own chrome wears the Frequency design system. */
  fontClass?: string
  /** The Space's own domain when it has one (spaces.domain); the Frequency Site tab shows it. */
  domain?: string | null
  /** Vera's questions-only block coach for the selected section (LIVE-4636, PROG-E8). Present only while EDITOR_CANVAS
   *  is on; absent, the inspector draws no coach at all. The server reads the block's fields from its type. */
  onCoach?: (input: { trigger: 'block-created' | 'asked'; blockType: string; values: Readonly<Partial<Record<string, string | boolean>>> }) => Promise<BlockCoaching | null>
  /** Vera lays out pasted notes as one infographic (LIVE-4947, ADR-2049); present only when SITE_VERA_INFOGRAPHIC_ENABLED is on. */
  onDraftInfographic?: (notes: string) => Promise<{ type: string; props: Record<string, unknown>; cleared: number } | { error: string }>
}
/** What the shortcut handler reads: a React key event (DAWN's root onKeyDown) or the document's (Frequency). */
type KeyLike = Pick<globalThis.KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'target' | 'preventDefault'>
/** The design's search-description length (Page Editor.html, Site tab: "Description 118 / 160") and title length. */
/** Undo depth: the Frequency design's 60 steps; DAWN keeps its 30. */
const HISTORY_DEPTH = FQ_EDITOR ? 60 : 30
const SEO_TITLE_ADVISED = 60
const SEO_DESCRIPTION_ADVISED = 160
/** The live website's address for a page (SCAN-970): the editor's back control returns here. */
/** The live site's home page, opened by "View live site" after a publish (LIVE-2321). */
export function liveSiteHref(host: string): string {
  return `https://${host}/`
}

export function websitePageUrl(host: string, slug: string): string {
  return `https://${host}/${slug === 'home' ? '' : slug}`
}
function savedAgo(at: number, now: number) {
  const minutes = Math.floor((now - at) / 60000)
  return minutes < 1 ? 'just now' : minutes < 60 ? `${minutes} min ago` : `${Math.floor(minutes / 60)} hr ago`
}
/** The width where the rails become overlays over the canvas: 820px in the Frequency editor
 *  (editor-shell.css, editor.css), DAWN's 767px otherwise. */
const PHONE_QUERY = FQ_EDITOR ? '(max-width:820px)' : '(max-width:767px)'
function readMobileViewport() { return window.matchMedia(PHONE_QUERY).matches }
function subscribeViewport(callback: () => void) {
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', callback)
  return () => query.removeEventListener('change', callback)
}

/** The editor's stored theme ids under their names (ADR-1726): Menswork is Bold, DAWN is Frequency. */
const WEBSITE_THEME_LABEL: Record<(typeof WEBSITE_THEMES)[number], string> = { Menswork: 'Bold', DAWN: 'Default', Midnight: 'Nocturne', Wildheart: 'Wildheart', Network: 'Network', NetworkKit: 'Network', Temple: 'Temple', TempleKit: 'Temple', Designer: 'Designer', FreeHuman: 'Honey', Services: 'Services', NewWorld: 'New World', CyberWitch: 'CyberWitch', Mindless: 'Mindless', AidenTyack: 'Aiden Tyack', DanielTyack: 'Daniel Tyack', CopperArmory: 'Conscious Copper Armory', JackUpTheVibe: 'Jack Up the Vibe', Travel: 'Travel', Meld: 'Meld', CoWork: 'Co-Work', HeartsOnFire: 'Hearts on Fire', CelestialTable: 'The Celestial Table', Shear: 'Shear', Boutique: 'Boutique', Celestial: 'Celestial', Craftsman: 'Craftsman', Alloy: 'Alloy' }
const EDITOR_THEME: Record<SiteThemeId, WebsiteTheme> = EDITOR_THEME_OF
/** The site theme an editor theme stands for (the inverse of EDITOR_THEME; a retired theme reads as Frequency). */
const siteThemeOf = (theme: (typeof WEBSITE_THEMES)[number]): SiteThemeId => (theme === 'Menswork' ? 'bold' : theme === 'Wildheart' ? 'wildheart' : theme === 'Network' ? 'network' : theme === 'NetworkKit' ? 'network-kit' : theme === 'Temple' ? 'temple' : theme === 'TempleKit' ? 'temple-kit' : theme === 'Midnight' ? 'midnight' : theme === 'Designer' ? 'designer' : theme === 'FreeHuman' ? 'free-human' : theme === 'Services' ? 'services' : theme === 'NewWorld' ? 'new-world' : theme === 'CyberWitch' ? 'cyberwitch' : theme === 'Mindless' ? 'mindless' : theme === 'AidenTyack' ? 'aiden-tyack' : theme === 'DanielTyack' ? 'daniel-tyack' : theme === 'CopperArmory' ? 'copper-armory' : theme === 'JackUpTheVibe' ? 'jack-up-the-vibe' : theme === 'Travel' ? 'travel' : theme === 'Meld' ? 'meld' : theme === 'CoWork' ? 'cowork' : theme === 'HeartsOnFire' ? 'hearts-on-fire' : theme === 'CelestialTable' ? 'celestial-table' : theme === 'Shear' ? 'shear' : theme === 'Boutique' ? 'boutique' : theme === 'Celestial' ? 'celestial' : theme === 'Craftsman' ? 'craftsman' : theme === 'Alloy' ? 'alloy' : 'frequency')
/** A page's publish state in the design's words (Pages tab and page menu dots). */
type PageState = 'live' | 'changed' | 'draft'
const PAGE_STATE_LABEL: Record<PageState, string> = { live: 'Published', changed: 'Draft changes', draft: 'Not published yet' }
const LOOK_LABEL: Record<SiteLookKey, string> = { corners: 'Corners', spacing: 'Spacing', header: 'Header', footer: 'Footer' }
const DEFAULT_STYLE: SiteStyle = { theme: 'frequency', fonts: 'frequency', synced: true, spaceFonts: 'frequency', look: { corners: null, spacing: null, header: null, footer: null } }

/** The design system's faces (Unbounded, Hanken Grotesk, Instrument Serif), asked for by the editor alone: the
 *  root layout never registers them (DEPLOY-SAFETY), and the CSP allows Google Fonts. */
const DS_FACES = 'https://fonts.googleapis.com/css2?family=Unbounded:wght@500;600&family=Hanken+Grotesk:wght@400;500;600;700&family=Instrument+Serif:ital@0;1&display=swap'
const TABS: { label: Tab; icon: typeof FileText }[] = [{ label: 'Pages', icon: FileText }, { label: 'Layers', icon: Layers }, { label: 'Add', icon: Plus }, { label: 'Theme', icon: Palette }, { label: 'Site', icon: Settings2 }]
/** The rail tabs' icons in the design (Page Editor.html): page, layers, plus, palette, settings. */
/** A named element's icon in Layers: words, a picture, or a button or link (LIVE-2678). */
const EL_ICON: Record<LayerElement['kind'], FqIconName> = { text: 'edit', picture: 'photo', action: 'link' }
const TAB_ICON: Record<Tab, FqIconName | FqEditorIconName> = { Pages: 'page', Layers: 'layers', Add: 'plus', Theme: 'palette', Site: 'settings' }
const DEVICES: { id: Device; icon: typeof Monitor; label: string }[] = [{ id: 'desktop', icon: Monitor, label: 'Desktop' }, { id: 'tablet', icon: Tablet, label: 'Tablet' }, { id: 'phone', icon: Smartphone, label: 'Phone' }]

/** The section's text values for Vera's block coach: strings only, read only. The server keeps its own fields. */
function coachValues(props: Record<string, unknown>): Record<string, string> {
  return Object.fromEntries(Object.entries(props).filter((entry): entry is [string, string] => typeof entry[1] === 'string'))
}

function Dialog({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null)
  // The kit trap moves focus to the first control, keeps Tab inside and hands focus back on close.
  useDialogFocusTrap(true, root)
  return <div ref={root} className={className ? `${k('we-modal')} ${className}` : k('we-modal')} role="dialog" aria-modal="true" aria-label={label} onClick={(event) => event.stopPropagation()}>{children}</div>
}

function Icon({ label, hint, children, className = '', ...props }: { label: string; hint?: string; children: ReactNode; className?: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button type="button" className={k(`we-icon ${className}`)} aria-label={label} title={hint ?? label} {...props}>{children}</button>
}

export function WebsiteEditorShell({ host, brandName, logo, brandAccent, author, initial, config, metadata, live, links, origin, onSave, onPropose, onLayout, onPresence, siteStyle, defaultAccent, onStyle, fontClass, domain, firstOpen = false, onTokenRequest, spaceSlug, claimedThemes, spaceId, onCoach, onDraftInfographic }: WebsiteEditorShellProps) {
  // PRIVATE THEMES: the shared catalog's public themes, plus this Space's own private ones (lib/theme/site-style.ts). Named as
  // the catalog list it stands in for, so every picker below still reads the one shared list.
  const SITE_THEMES = themesForSpace(spaceSlug, claimedThemes)
  const [people, setPeople] = useState<WebsitePresence[]>([])
  const cursor = useRef<WebsitePresence['cursor']>(null)
  useEffect(() => {
    if (!onPresence) return
    let active = true
    let running = false
    async function sync() {
      if (running || document.hidden) return
      running = true
      try { const result = await onPresence!(cursor.current); if (active && result.ok) setPeople(result.people) } catch { /* Presence expires automatically when a connection drops. */ } finally { running = false }
    }
    void sync()
    const timer = window.setInterval(() => void sync(), 5000)
    return () => { active = false; window.clearInterval(timer) }
  }, [onPresence])
  const [draft, setDraft] = useState(initial.draft)
  const [style, setStyle] = useState<SiteStyle>(() => siteStyle ?? { ...DEFAULT_STYLE, theme: siteThemeOf(initial.draft.theme) })
  const [styleError, setStyleError] = useState('')
  // THEME DRAFTS: the canvas wears the ACTIVE draft's theme and global styles. The live style (`style`) is what visitors
  // see now and changes only on publish, so a draft that is another theme gets that theme's own fonts and styles here.
  const lookStyle = useMemo<SiteStyle>(() => {
    const theme = siteThemeOf(draft.theme)
    const same = theme === style.theme
    const own = draftLook(draft.look) as SiteStyle['look'] | undefined
    const dials = draft.look ? draftDials(draft.look) : same ? style.dials : undefined
    return { ...style, theme, fonts: same ? style.fonts : SITE_THEME_DEFS.find((t) => t.id === theme)!.defaultFonts, look: own ?? (same ? style.look : { corners: null, spacing: null, header: null, footer: null }), dials }
  }, [style, draft.theme, draft.look])
  async function saveStyle(patch: Parameters<NonNullable<WebsiteEditorShellProps['onStyle']>>[0], optimistic: SiteStyle) {
    const before = style
    setStyle(optimistic)
    setStyleError('')
    if (!onStyle) return
    const result = await onStyle(patch).catch(() => ({ ok: false as const, error: 'Your style was not saved. Check your connection and try again.' }))
    if (result.ok) setStyle(result.style)
    else { setStyle(before); setStyleError(result.error) }
  }
  const [choosingLogo, setChoosingLogo] = useState(false)
  const websiteBrand = resolveWebsiteBrand(draft, { logo, accent: brandAccent })
  const activeLogo = websiteBrand.logo
  const chromeDefaults = { name: brandName, tagline: (metadata?.websiteChrome as { tagline?: string | null } | undefined)?.tagline ?? null, cta: (metadata?.websiteChrome as { cta?: { label: string; href: string } | null } | undefined)?.cta ?? null }
  const latest = useRef(initial.draft)
  const revision = useRef(initial.revision)
  const saved = useRef(JSON.stringify(initial.draft))
  const busy = useRef(false)
  const [persisted, setPersisted] = useState(initial)
  const [status, setStatus] = useState<'saved' | 'saving' | 'unsaved' | 'error' | 'conflict'>('saved')
  const [error, setError] = useState('')
  const [pageSlug, setPageSlug] = useState('home')
  const [selectedId, setSelectedId] = useState<string | null>(initial.draft.pages[0]?.doc.content[0]?.props.id ?? null)
  /** The section this tab just added (LIVE-4636): the one moment Vera's block coach may speak first. Picking another
   *  section by hand ends it, as on the canvas (useCanvasDocument createdId). */
  const [createdId, setCreatedId] = useState<string | null>(null)
  const [tab, setTab] = useState<Tab>('Layers')
  const [panel, setPanel] = useState<Panel>('inspect')
  const isMobile = useSyncExternalStore(subscribeViewport, readMobileViewport, () => false)
  const [leftChoice, setLeft] = useState<boolean | null>(null)
  const [rightChoice, setRight] = useState<boolean | null>(null)
  const [deviceChoice, setDevice] = useState<Device | null>(null)
  const left = leftChoice ?? !isMobile
  const right = rightChoice ?? !isMobile
  const device = deviceChoice ?? (isMobile ? 'phone' : 'desktop')
  // On a Frequency phone both rails are overlays on the same canvas, so opening one folds the other.
  const oneRail = FQ_EDITOR && isMobile
  function openLeft() { setLeft(true); if (oneRail) setRight(false) }
  function openRight() { setRight(true); if (oneRail) setLeft(false) }
  const [preview, setPreview] = useState(false)
  // The DAWN Site Editor (LIVE-907): the inspector's sub-tabs and the page menu in the top bar.
  const [inspTab, setInspTab] = useState<'content' | 'design' | 'advanced'>('content')
  const [pageMenu, setPageMenu] = useState(false)
  const [modal, setModal] = useState<'publish' | 'templates' | 'insert' | 'delete-page' | 'menu' | 'theme' | 'layouts' | null>(null)
  const [filter, setFilter] = useState('')
  const [addTab, setAddTab] = useState<AddTab>('Sections')
  const [igNotes, setIgNotes] = useState('')
  const [igBusy, setIgBusy] = useState(false)
  // PICK YOUR LOOK (LIVE-2043): a website that has never been saved or published (the page says so: `firstOpen`) opens on the first-pick sheet. A skip
  // or an open marks it seen on this browser, and any pick saves the draft, so it does not come back.
  const firstPickKey = `fq-first-pick:${host}`
  // Read on the client only (the server snapshot says "seen"), so the server render and hydration agree.
  const firstPickSeen = useSyncExternalStore(noSubscribe, () => { try { return window.localStorage.getItem(firstPickKey) === '1' } catch { return false } }, () => true)
  const [firstPickChoice, setFirstPickChoice] = useState<'open' | 'closed' | null>(null)
  const firstPick = firstPickChoice ? firstPickChoice === 'open' : FQ_EDITOR && firstOpen && !firstPickSeen
  const setFirstPick = (open: boolean) => setFirstPickChoice(open ? 'open' : 'closed')
  function closeFirstPick() {
    try { window.localStorage.setItem(firstPickKey, '1') } catch { /* storage blocked: the saved draft keeps it closed */ }
    setFirstPick(false)
  }
  const [insertAt, setInsertAt] = useState<number | null>(null)
  const [pageName, setPageName] = useState('')
  const [publishWhen, setPublishWhen] = useState<'now' | 'schedule'>('now')
  const [scheduledAt, setScheduledAt] = useState('')
  const [comment, setComment] = useState('')
  const [pinPosition, setPinPosition] = useState<{ blockId: string; x: number; y: number } | null>(null)
  const [replies, setReplies] = useState<Record<string, string>>({})
  const [request, setRequest] = useState('')
  // LIVE-2162: a screenshot the owner dropped, pasted or picked for the next ask, already shrunk. Sent once, never kept.
  const [shot, setShot] = useState<string | null>(null)
  const shotSelection = useRef(0)
  const [shotPreparing, setShotPreparing] = useState(false)
  const [shotOver, setShotOver] = useState(false)
  const [textSelection, setTextSelection] = useState<{ blockId: string; field: string; path: (string | number)[]; value: string } | null>(null)
  // The field the owner is typing in on the inspector, lit on the canvas (lib/sites/editor/field-sync.ts).
  const [fieldFocus, setFieldFocus] = useState<FieldFocus | null>(null)
  // Layers per element (LIVE-2678): the named element picked in the rail or on the canvas, the elements the selected section
  // draws (the canvas reports them), and a count of rail picks so each one scrolls the canvas to its element.
  const [pickedEl, setPickedEl] = useState<{ blockId: string; name: string } | null>(null)
  const [layerEls, setLayerEls] = useState<{ blockId: string; list: LayerElement[] } | null>(null)
  const [revealEl, setRevealEl] = useState(0)
  const coachContext = useMemo(() => ({ draft, pageSlug, selectedId, textSelection }), [draft, pageSlug, selectedId, textSelection])
  const [coachReply, setCoachReply] = useState<{ context: typeof coachContext; questions: string[] } | null>(null)
  const coachingQuestions = coachReply?.context === coachContext ? coachReply.questions : []
  function setCoachingQuestions(questions: string[]) {
    setCoachReply(questions.length ? { context: coachContext, questions } : null)
  }
  const [replyStatus, setVeraStatus] = useState('')
  // Identity changes even if Undo later brings back the same document.
  const reviewContext = useMemo(() => ({ draft, style, pageSlug }), [draft, style, pageSlug])
  const [review, setLayoutProposal] = useState<{ context: typeof reviewContext; slug: string; menu: WebsiteVeraStyleMenu; note: string; changes: WebsiteVeraChange[]; ticked: boolean[]; refused: string[]; preview?: boolean } | null>(null)
  const layoutProposal = review?.context === reviewContext ? review : null
  const outdatedReview = 'Your draft changed. Ask Vera again to review the latest version.'
  const veraStatus = review && !layoutProposal ? outdatedReview
    : coachingQuestions.length ? 'Consider these questions as you write in your own words.' : replyStatus
  const [asking, setAsking] = useState(false)
  // Frequency-only view state (no effect on the draft): the top bar's page menu and the inspector tab.
  const [pickOpen, setPickOpen] = useState(false)
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('content')
  // The stage zoom (design: 50 to 100 percent in tens), the Layers drop marker and the toast line. View only.
  const [zoom, setZoom] = useState(100)
  const [dropId, setDropId] = useState<string | null>(null)
  // A finger moves a layer by a long press and a drag (PROG-E6); a mouse keeps the HTML drag below.
  const layerTouch = useLayerTouchDrag({ onOver: setDropId, onDrop: dropLayer })
  const [toast, setToast] = useState('')
  // LIVE-2321: after a publish the toolbar keeps a "View live site" link beside Publish, so the person can
  // open what they just put live (the toast alone named the host with nothing to click).
  const [publishedLive, setPublishedLive] = useState(false)
  const liveSiteUrl = liveSiteHref(host)
  const toastTimer = useRef<number | undefined>(undefined)
  const toastMounted = useRef(true)
  useEffect(() => {
    toastMounted.current = true
    return () => {
      toastMounted.current = false
      window.clearTimeout(toastTimer.current)
      toastTimer.current = undefined
    }
  }, [])
  // When the draft last saved, for the design's "Draft saved · 2 min ago"; the clock ticks once a minute.
  const [savedAt, setSavedAt] = useState<number | null>(null)
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { if (!FQ_EDITOR) return; const timer = window.setInterval(() => setNow(Date.now()), 60000); return () => window.clearInterval(timer) }, [])
  const veraInput = useRef<HTMLInputElement>(null)
  // Vera is a tab at the bottom right that opens and closes (it covers the canvas when open); the choice is
  // remembered on this device, and ⌘K or the tab brings it back. View state only, no effect on the draft.
  const veraHidden = useSyncExternalStore(subscribeVeraHidden, readVeraHidden, () => false)
  const focusVeraNext = useRef(false)
  function putVeraAway(hidden: boolean, focus = false) {
    focusVeraNext.current = focus && !hidden
    writeVeraHidden(hidden)
    if (FQ_EDITOR) say(hidden ? 'Vera is hidden. Press Command K to bring it back.' : 'Vera is back')
  }
  useEffect(() => { if (!veraHidden && focusVeraNext.current) { focusVeraNext.current = false; veraInput.current?.focus() } }, [veraHidden])
  const pickRef = useRef<HTMLDivElement>(null)
  const uid = useId()
  function say(message: string) {
    if (!toastMounted.current) return
    setToast(message)
    window.clearTimeout(toastTimer.current)
    toastTimer.current = window.setTimeout(() => setToast(''), 2600)
  }
  /** Share: copy the live website's address (the design's Share button). */
  async function share() {
    const url = `https://${host}/`
    try { await navigator.clipboard.writeText(url); say('Website link copied. Anyone with it can view your live site.') }
    catch { say(`Copy this link: ${url}`) }
  }
  const history = useRef<WebsiteSnapshot[]>([])
  const future = useRef<WebsiteSnapshot[]>([])
  const [historyCounts, setHistoryCounts] = useState({ past: 0, future: 0 })
  const snapshotKey = JSON.stringify(draft)
  const page = draft.pages.find((p) => p.slug === pageSlug) ?? draft.pages[0]
  // A THEME PER PAGE (LIVE-699): the page's own theme from the shared site style, else the draft's. The canvas
  // wears it, with the page theme's own defaults for any global style left to "the theme's own".
  // THE PREVIEW IS THE PUBLISHED PAGE: the theme, the font set and the brand accent resolve through the live
  // site's own resolver (lib/sites/site-render-style.ts) over the editor's live style, so a Theme tab pick
  // repaints the canvas at once and a Frequency site wears the owner's fonts and accent, not DAWN's defaults.
  const pageTheme = style.pages?.[page.slug] ?? null
  const pageSlugNow = page.slug
  const brandAccentNow = websiteBrand.accent
  const render = useMemo(() => siteRenderStyle(sitePageStyle(lookStyle, pageSlugNow), brandAccentNow, defaultAccent ?? null), [lookStyle, pageSlugNow, brandAccentNow, defaultAccent])
  const resolvedTheme = render.editorTheme
  const resolvedVars = useMemo(() => siteCanvasVars(render), [render])
  // TRY IT ON (LIVE-1863): a candidate theme worn over this Space's own pages. Client only, nothing saved. The canvas
  // keeps the current look until the legacy skin has loaded, so the swap is one commit and never draws bare.
  const [tryId, setTryId] = useState<SiteThemeId | null>(null)
  const pageDocs = useMemo(() => draft.pages.map((item) => item.doc), [draft.pages])
  // The contract skin also dresses the SAVED theme's foreign blocks (a Services hero on a Designer site): the published
  // page sends it (site-page.tsx), so the canvas must too, or those blocks draw bare in the editor (Daniel, 2026-11-04).
  const trySkin = useTryItOnSkin(pageDocs, tryId ?? lookStyle.theme)
  const trying = tryId && typeof trySkin === 'string' && EDITOR_THEME[tryId] !== resolvedTheme ? tryId : null
  const canvasTheme = trying ? EDITOR_THEME[trying] : resolvedTheme
  const canvasVars = trying ? websiteThemeVars(canvasTheme, render.accent) : resolvedVars
  const trySheet = typeof trySkin === 'string' && trySkin ? { css: trySkin, themeId: trying ?? lookStyle.theme } : null
  const pageLookStyle = render.lookStyle
  const activeAccent = render.accent
  const accentValue = String(canvasVars['--th-accent' as keyof React.CSSProperties])
  const colorInputValue = /^#[0-9a-f]{3}$/i.test(accentValue) ? `#${accentValue.slice(1).split('').map((part) => part + part).join('')}` : accentValue
  const selected = selectedId ? findBlockDeep(page.doc, config, selectedId) : null
  /** The home page's document: placements on a private theme kit's sections live there (LIVE-4638). */
  const kitDoc = (draft.pages.find((p) => p.slug === 'home') ?? page).doc
  // applyKit assigns ordinary editable blocks IDs such as kit-home-0. Only a section outside
  // the page document belongs to the private renderer's placement-only inspector.
  const kitSelected = !selected && isKitSectionKey(selectedId) ? selectedId : null
  const activeEl = pickedEl && pickedEl.blockId === selectedId ? pickedEl.name : null
  const railEls = layerEls && layerEls.blockId === selectedId ? layerEls.list : []
  // Canvas → rail (LIVE-2678): the row of what was picked, the element or else its section, scrolls into view in Layers.
  useEffect(() => {
    if (tab !== 'Layers' || !selectedId) return
    const rows = Array.from(document.querySelectorAll<HTMLElement>(activeEl ? '[data-layer-el]' : '[data-layer-id]'))
    const row = rows.find((el) => activeEl ? el.dataset.layerEl === activeEl : el.dataset.layerId === selectedId)
    row?.scrollIntoView?.({ block: 'nearest', behavior: window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [tab, selectedId, activeEl, railEls.length])
  const outline = useMemo(() => buildOutline(page.doc, config), [page.doc, config])
  // The Layers tree is one tab stop (PROG-E6 item 6): the row last focused, else the selected block, else the first.
  const layerRows = useMemo(() => flattenLayers(outline), [outline])
  const [layerFocus, setLayerFocus] = useState<string | null>(null)
  const layerStop = layerFocus && layerRows.some((row) => row.id === layerFocus) ? layerFocus : layerTabStop(layerRows, selectedId)
  const groups = useMemo(() => derivePickerGroups(config, page.doc, 'website', canvasTheme), [page.doc, config, canvasTheme])
  // The Add panel's tabs (ADR-1739 L2): the same palette, sorted by what the owner wants to add, plus the theme's
  // ready-made infographic sets. Presets read the site theme id (the pack keys), the one being tried on first.
  const addTabs = useMemo(() => addPanelTabs(config, groups), [config, groups])
  const addPresets = useMemo(() => addablePresets(tryId ?? lookStyle.theme, addTabs), [tryId, lookStyle.theme, addTabs])
  const shownAddTab = addTabs.some((t) => t.tab === addTab) ? addTab : addTabs[0]?.tab
  const activeComments = page.comments.filter((c) => !c.resolved)
  const changedPages = draft.pages.filter((p) => {
    const published = persisted.published?.pages.find((b) => b.slug === p.slug)
    return !published || JSON.stringify({ ...p, comments: [] }) !== JSON.stringify(published)
  })
  const removedPages = persisted.published?.pages.filter((item) => !draft.pages.some((current) => current.slug === item.slug)) ?? []
  const navigationChanged = JSON.stringify(draft.pages.map(({ slug, label }) => ({ slug, label }))) !== JSON.stringify(persisted.published?.pages.map(({ slug, label }) => ({ slug, label })))
  const chromeChanged = JSON.stringify(draft.chrome) !== JSON.stringify(persisted.published?.chrome)
  const brandChanged = JSON.stringify(draft.brand) !== JSON.stringify(persisted.published?.brand)
  const lookChanged = JSON.stringify(draft.look ?? null) !== JSON.stringify(persisted.published?.look ?? null)
  const dirty = changedPages.length > 0 || draft.theme !== persisted.published?.theme || lookChanged || brandChanged || chromeChanged || navigationChanged

  // THE CHANGE LOG (Frequency, HANDOFF-PAGE-EDITOR.md §7): each mutation's human label ("Edited Hero",
  // "Reordered sections", "Removed FAQ"), deduped, for the Publish badge and the publish modal. View state only;
  // it clears on publish. DAWN ignores the labels.
  const [changes, setChanges] = useState<string[]>(() => (FQ_EDITOR ? pendingChangeLabels(initial.draft, initial.published) : []))
  // A TYPING BURST (Frequency): consecutive edits that share a burst key (one field, one focus) make ONE undo
  // step. Any other mutation, an undo, or focus leaving the field ends the burst.
  const burst = useRef<string | null>(null)
  const commit = useCallback((next: WebsiteSnapshot, meta?: { label?: string; burst?: string }) => {
    if (!validWebsiteSnapshot(next)) { setError('This change exceeds the website’s supported limits. Keep up to 30 pages, 200 sections per page and 100 comments per page. Your saved draft is unchanged.'); return }
    if (JSON.stringify(next) === JSON.stringify(latest.current)) return
    setError('')
    const continuing = FQ_EDITOR && !!meta?.burst && burst.current === meta.burst
    if (!continuing) history.current = [...history.current.slice(-(HISTORY_DEPTH - 1)), latest.current]
    burst.current = FQ_EDITOR ? meta?.burst ?? null : null
    future.current = []
    setDraft(next); latest.current = next; setStatus('unsaved'); setHistoryCounts({ past: history.current.length, future: future.current.length })
    const label = meta?.label
    if (FQ_EDITOR && label) setChanges((list) => (list.includes(label) ? list : [...list, label]))
  }, [])
  // Focus leaving a field closes its typing burst, so the next edit there is a new undo step.
  useEffect(() => {
    if (!FQ_EDITOR) return
    const end = () => { burst.current = null }
    document.addEventListener('focusout', end)
    return () => document.removeEventListener('focusout', end)
  }, [])
  /** A block type's defaults and field keys, for a theme switch that swaps a theme-only piece to its fallback. */
  const packDefaults = (type: string) => { const c = config.components[type]; return c ? { props: { ...(c.defaultProps ?? {}) }, keys: Object.keys(c.fields ?? {}) } : null }
  const blockName = (id: string | null | undefined, doc = page.doc) => { const type = id ? findBlockDeep(doc, config, id)?.type : undefined; return type ? config.components[type]?.label ?? type : 'Section' }
  /** The snapshot with this page's document replaced: stale layout positions and comments on removed blocks drop out. */
  function withPageDoc(snapshot: WebsiteSnapshot, doc: Data): WebsiteSnapshot {
    const layout = doc.root.props?.websiteLayout
    if (layout && typeof layout === 'object') doc = { ...doc, root: { ...doc.root, props: { ...doc.root.props, websiteLayout: Object.fromEntries(Object.entries(layout).filter(([id]) => isKitSectionKey(id) || !!findBlockDeep(doc, config, id))) } } }
    return { ...snapshot, pages: snapshot.pages.map((p) => p.slug === page.slug ? { ...p, doc, comments: p.comments.filter((comment) => !!findBlockDeep(doc, config, comment.blockId)) } : p) }
  }
  function updateDoc(doc: Data, meta?: { label?: string; burst?: string }) { commit(withPageDoc(latest.current, doc), meta) }
  const updateDisplay = useCallback((id: string, value: SectionDisplay | null, typing = false) => {
    const current = latest.current
    const target = current.pages.find((p) => p.slug === page.slug)
    const type = target ? findBlockDeep(target.doc, config, id)?.type : undefined
    commit({ ...current, pages: current.pages.map((p) => p.slug === page.slug ? { ...p, doc: updateSectionDisplay(p.doc, id, device, value) } : p) }, { label: `Styled ${type ? config.components[type]?.label ?? type : 'section'}`, burst: typing ? `display:${id}` : undefined })
  }, [page.slug, device, commit, config])
  /** A private theme kit's section (LIVE-4638): its per-device layout lives on the home page, whichever page is open. */
  const updateKitDisplay = useCallback((key: string, value: SectionDisplay | null) => {
    const current = latest.current
    commit({ ...current, pages: current.pages.map((p) => p.slug === 'home' ? { ...p, doc: updateSectionDisplay(p.doc, key, device, value) } : p) }, { label: `Moved ${kitSectionLabel(key)}` })
  }, [device, commit])
  /** Frequency: write a section's per-device visibility, or its all-device tone / width / anchor. */
  function updateSection(id: string, change: (doc: Data) => Data, label: string) {
    commit({ ...latest.current, pages: latest.current.pages.map((p) => p.slug === page.slug ? { ...p, doc: change(p.doc) } : p) }, { label })
  }
  function setVisible(id: string, target: Device, visible: boolean) {
    updateSection(id, (doc) => setSectionVisibility(doc, id, target, visible), 'Visibility')
    say(visible ? `Showing on ${target}` : `Hidden on ${target}`)
  }
  function editProps(id: string, props: Record<string, unknown>, typing = false) { updateDoc(updateBlockPropsDeep(page.doc, config, id, { ...props, sample: undefined }), { label: `Edited ${blockName(id)}`, burst: typing ? `props:${page.slug}:${id}` : undefined }) }
  function travel(redo: boolean) {
    const stack = redo ? future.current : history.current
    const next = stack.pop()
    if (!next) return
    burst.current = null
    if (redo) history.current.push(latest.current); else future.current.push(latest.current)
    setDraft(next); latest.current = next; setStatus('unsaved'); setHistoryCounts({ past: history.current.length, future: future.current.length })
    // Undoing back to what is live empties the change log, so the badge and modal never list undone work.
    if (FQ_EDITOR && pendingChangeLabels(next, persisted.published).length === 0) setChanges([])
    say(redo ? 'Redone' : 'Undone')
  }
  const saveOnce = useCallback(async (publish: boolean, schedule?: string | null): Promise<boolean> => {
    const captured = latest.current
    setStatus('saving'); setError('')
    try {
      const result = await onSave(revision.current, captured, publish, schedule)
      if (!result.ok) { setStatus(result.conflict ? 'conflict' : 'error'); setError(result.error); return false }
      revision.current = result.state.revision
      saved.current = JSON.stringify(captured)
      setPersisted(result.state)
      setStatus(JSON.stringify(latest.current) === saved.current ? 'saved' : 'unsaved')
      setSavedAt(Date.now()); setNow(Date.now())
      if (publish || schedule) { setModal(null); setChanges([]); say(schedule ? `Scheduled for ${formatStamp(schedule)}` : `Published to ${host}`); if (!schedule) setPublishedLive(true) }
      return true
    } catch { setStatus('error'); setError('Could not reach your website. Your changes are still here. Try saving again.'); return false }
  // eslint-disable-next-line react-hooks/exhaustive-deps -- say() and host only phrase the toast
  }, [onSave])
  // ONE SAVE AT A TIME, AND NONE FORGOTTEN (LIVE-4814). A save asked for while another is on its way used to be
  // dropped: Publish did nothing, and an edit made during a slow save was not kept until the next edit. It waits
  // its turn now, and a publish or a schedule is never replaced by an autosave. A failed save drops what waits,
  // because the person has an error to read first.
  const waiting = useRef<{ publish: boolean; schedule?: string | null } | null>(null)
  const save = useCallback(async (publish = false, schedule?: string | null) => {
    const asked = publish || schedule !== undefined
    if (busy.current) { if (asked || !waiting.current) waiting.current = { publish, schedule }; return }
    busy.current = true
    try {
      if (!(await saveOnce(publish, schedule))) return
      while (waiting.current) {
        const next: { publish: boolean; schedule?: string | null } = waiting.current
        waiting.current = null
        if (!next.publish && next.schedule === undefined && JSON.stringify(latest.current) === saved.current) continue
        if (!(await saveOnce(next.publish, next.schedule))) return
      }
    } finally { waiting.current = null; busy.current = false }
  }, [saveOnce])
  useEffect(() => {
    if (status !== 'unsaved' || snapshotKey === saved.current) return
    const timer = setTimeout(() => { void save() }, 700)
    return () => clearTimeout(timer)
  }, [snapshotKey, status, save])
  useEffect(() => {
    const guard = (e: BeforeUnloadEvent) => { if (JSON.stringify(latest.current) !== saved.current) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', guard)
    return () => window.removeEventListener('beforeunload', guard)
  }, [])
  function select(id: string) { if (id !== selectedId) { setTextSelection(null); setFieldFocus(null) } if (id !== createdId) setCreatedId(null); setSelectedId(id); setPickedEl(null); setPanel('inspect'); openRight() }
  /** A named element picked on the canvas (null: the section's own space), after the click selected its section. */
  function selectElement(blockId: string, name: string | null) { setPickedEl(name ? { blockId, name } : null) }
  /** A named element picked in the rail: the canvas scrolls to it, the inspector to its field. */
  function pickLayerElement(blockId: string, name: string) { setTextSelection(null); setFieldFocus(null); setSelectedId(blockId); setPickedEl({ blockId, name }); setRevealEl((n) => n + 1); setPanel('inspect'); openRight() }
  const reportElements = useCallback((blockId: string, list: LayerElement[]) => setLayerEls((prev) => prev && prev.blockId === blockId && sameElements(prev.list, list) ? prev : { blockId, list }), [])
  // Frequency opens the rail's Add tab at that position (the design's insert points); DAWN opens its dialog.
  function insert(index: number) { setInsertAt(index); setFilter(''); if (FQ_EDITOR) { setTab('Add'); openLeft(); setPreview(false) } else setModal('insert') }
  function pickBlock(type: string) {
    const added = addBlock(page.doc, config, type)
    if (!added.id) return
    // Frequency with no insert point adds after the selected section, as the design's Add tab does.
    const selectedIndex = selectedId ? page.doc.content.findIndex((block) => block.props.id === selectedId) : -1
    const at = insertAt ?? (FQ_EDITOR && selectedIndex >= 0 ? selectedIndex + 1 : null)
    const doc = at === null ? added.data : moveBlockTo(added.data, config, added.id, { parentId: null, slotKey: null, index: at })
    updateDoc(doc, { label: `Added ${config.components[type]?.label ?? type}` }); select(added.id); setCreatedId(added.id); setModal(null); setInsertAt(null); if (FQ_EDITOR) { setTab('Layers'); say(`${config.components[type]?.label ?? type} added`) }
  }
  /** A ready-made set (a theme pack preset): its blocks go in together, in order, at the insert point, as one undo step. */
  /** Vera's infographic draft (LIVE-4947): a new section with her layout of the owner's notes, one undo step. Numbers she
   *  could not find in the notes arrive empty, so the figure shows "needs a number" and Publish waits for them. */
  async function draftInfographic() {
    if (!onDraftInfographic || igBusy) return
    setIgBusy(true)
    const result = await onDraftInfographic(igNotes).catch(() => ({ error: 'Vera could not lay that out just now.' }))
    setIgBusy(false)
    if ('error' in result) { say(result.error); return }
    const added = addBlock(page.doc, config, result.type)
    if (!added.id) { say('That kind is at its limit on this page.'); return }
    const filled = { ...added.data, content: added.data.content.map((block) => (block.props.id === added.id ? { ...block, props: { ...block.props, ...result.props, id: added.id } } : block)) }
    const selectedIndex = selectedId ? page.doc.content.findIndex((block) => block.props.id === selectedId) : -1
    const at = insertAt ?? (FQ_EDITOR && selectedIndex >= 0 ? selectedIndex + 1 : null)
    const doc = at === null ? filled : moveBlockTo(filled, config, added.id, { parentId: null, slotKey: null, index: at })
    updateDoc(doc, { label: 'Added Vera\'s infographic' }); select(added.id); setCreatedId(added.id); setInsertAt(null); setIgNotes('')
    if (FQ_EDITOR) setTab('Layers')
    say(result.cleared ? `Vera laid it out. ${result.cleared} ${result.cleared === 1 ? 'number was' : 'numbers were'} not in your notes, so ${result.cleared === 1 ? 'it is' : 'they are'} left for you to fill.` : 'Vera laid it out from your words. Check it over before you publish.')
  }
  function pickPreset(preset: { label: string; types: string[] }) {
    const selectedIndex = selectedId ? page.doc.content.findIndex((block) => block.props.id === selectedId) : -1
    let at = insertAt ?? (FQ_EDITOR && selectedIndex >= 0 ? selectedIndex + 1 : null)
    let doc = page.doc
    const ids: string[] = []
    for (const type of preset.types) {
      const added = addBlock(doc, config, type)
      if (!added.id) continue
      doc = at === null ? added.data : moveBlockTo(added.data, config, added.id, { parentId: null, slotKey: null, index: at })
      if (at !== null) at += 1
      ids.push(added.id)
    }
    if (!ids.length) return
    updateDoc(doc, { label: `Added ${preset.label}` }); select(ids[0]); setCreatedId(ids[0]); setModal(null); setInsertAt(null)
    if (FQ_EDITOR) { setTab('Layers'); say(`${preset.label} added: ${ids.length} ${ids.length === 1 ? 'section' : 'sections'}. Fill in the numbers before you publish.`) }
  }
  function action(id: string, kind: 'up' | 'down' | 'copy' | 'comment' | 'delete' | 'hide') {
    if (kind === 'comment') { setSelectedId(id); setPanel('comments'); openRight(); return }
    if (kind === 'hide') { const display = sectionDeviceLayout(page.doc, id, device); updateDisplay(id, { ...display, hidden: !display.hidden }); return }
    if (kind === 'up' || kind === 'down') updateDoc(nudgeBlock(page.doc, config, id, kind === 'up' ? -1 : 1), { label: 'Reordered sections' })
    const name = config.components[findBlockDeep(page.doc, config, id)?.type ?? '']?.label ?? 'Section'
    if (kind === 'copy') { const next = duplicateWebsiteSection(page.doc, config, id); updateDoc(next.data, { label: `Added ${name}` }); if (next.id) select(next.id); say(`${name} duplicated`) }
    if (kind === 'delete') { const at = page.doc.content.findIndex((b) => b.props.id === id); updateDoc(removeBlockDeep(page.doc, config, id).data, { label: `Removed ${name}` }); setSelectedId(page.doc.content[at + 1]?.props.id ?? page.doc.content[at - 1]?.props.id ?? null); say(`${name} removed. Undo with ⌘Z.`) }
  }
  function reorderSections(ids: string[], targetId: string) {
    const content = page.doc.content
    const moving = content.filter((block) => ids.includes(block.props.id!))
    const remaining = content.filter((block) => !ids.includes(block.props.id!))
    const target = remaining.findIndex((block) => block.props.id === targetId)
    if (!moving.length || target < 0) return
    updateDoc({ ...page.doc, content: [...remaining.slice(0, target), ...moving, ...remaining.slice(target)] }, { label: 'Reordered sections' })
  }
  function pickPage(slug: string) {
    if (slug !== pageSlug) {
      shotSelection.current++
      setShot(null)
      setShotPreparing(false)
      setVeraStatus('')
      setLayoutProposal(null)
    }
    setTextSelection(null); setFieldFocus(null); setPageSlug(slug); setSelectedId(null); setPanel('inspect'); if (window.matchMedia(PHONE_QUERY).matches) setLeft(false) }
  function togglePreview(next = !preview) { setPreview(next); if (FQ_EDITOR) say(next ? 'Preview. Press Esc to keep editing.' : 'Back to editing') }
  function keys(e: KeyLike) {
    const target = e.target as HTMLElement
    const mod = e.metaKey || e.ctrlKey
    if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); void save(); return }
    // The design's shortcuts: ⌘P previews, ⌘K asks Vera (both designs; Frequency also announces the preview).
    if (mod && e.key.toLowerCase() === 'p') { e.preventDefault(); togglePreview(); return }
    if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); if (FQ_EDITOR) { if (preview) setPreview(false); if (veraHidden) putVeraAway(false, true); else veraInput.current?.focus() } else document.querySelector<HTMLInputElement>('.we-vera-bar input')?.focus(); return }
    if (FQ_EDITOR && mod && e.key === '\\') { e.preventDefault(); putVeraAway(!veraHidden, true); return }
    if (e.key === 'Escape') { setModal(null); if (preview) togglePreview(false); setPickOpen(false); setPageMenu(false); return }
    if (!target?.closest || target.closest('input,textarea,select,[contenteditable=true]')) return
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); travel(e.shiftKey) }
    if (e.key === '/') { e.preventDefault(); insert(page.doc.content.length) }
  }
  // Frequency listens on the document, so the shortcuts work before anything in the editor has focus.
  const keysRef = useRef(keys)
  useEffect(() => { keysRef.current = keys })
  useEffect(() => {
    if (!FQ_EDITOR) return
    const listener = (event: globalThis.KeyboardEvent) => { if (!event.defaultPrevented) keysRef.current(event) }
    document.addEventListener('keydown', listener)
    return () => document.removeEventListener('keydown', listener)
  }, [])
  // The page menu closes on a click outside it, as the design's does.
  useEffect(() => {
    if (!pickOpen) return
    const close = (event: MouseEvent) => { if (!pickRef.current?.contains(event.target as Node)) setPickOpen(false) }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [pickOpen])
  /** Apply a starter kit to the draft as ONE undoable step. The kit loads on demand, so its pages never ride in the
   *  editor's first load. A theme change saves the site style the way the Theme tab does. */
  /** Switch the website theme: one undo step, positions reset to the new layout, style saved at once. */
  function pickTheme(t: (typeof SITE_THEME_DEFS)[number]) {
    const theme = EDITOR_THEME[t.id]
    if (theme === draft.theme) return
    // DRAFT ONLY: the live site keeps its theme until this draft is published. Theme-only pieces of another theme's
    // element pack swap to their fallbacks in the same undo step, and the message lists them (ADR-1739 rule 4).
    const changes: PackChange[] = []
    const pages = draft.pages.map((item) => {
      const swapped = swapPackItems(item.doc, t.id, packDefaults)
      changes.push(...swapped.changes)
      return { ...item, doc: resetDocumentPlacements(swapped.doc) }
    })
    commit({ ...draft, theme, look: undefined, pages }, { label: 'Theme' })
    const line = packChangeLine(changes, (type) => config.components[type]?.label ?? type)
    say(line ? `Theme changed in this draft. ${line}` : 'Theme changed in this draft')
  }
  /** One global style on the ACTIVE draft. It is saved with the draft and goes live when the draft is published. */
  function setLook(key: SiteLookKey, value: string | null) {
    const next = Object.entries({ ...lookStyle.look, ...lookStyle.dials, [key]: value }).filter(([, v]) => v != null)
    commit({ ...draft, look: Object.fromEntries(next) as NonNullable<WebsiteSnapshot['look']> }, { label: 'Style' })
  }
  // THE THEME EDITOR'S DIALS (LIVE-1997): written into the same draft `look`, so each change is one undo step and goes
  // live on publish. A value equal to the theme's own is not stored (`null`), exactly as the four legacy styles.
  function lookWith(patch: Record<string, string | null>, drop: readonly string[] = []): NonNullable<WebsiteSnapshot['look']> {
    const base: Record<string, string | null | undefined> = { ...lookStyle.look, ...lookStyle.dials }
    for (const key of drop) delete base[key]
    return Object.fromEntries(Object.entries({ ...base, ...patch }).filter(([, v]) => v != null)) as NonNullable<WebsiteSnapshot['look']>
  }
  function changeDials(patch: Record<string, string | null>, drop: readonly string[] = [], label = 'Style') {
    commit({ ...draft, look: lookWith(patch, drop) }, { label })
  }
  function setBrandAccent(accent: string | null, burst?: string) {
    const look = accentInLooks && draft.look?.accent ? lookWith({}, ['accent']) : draft.look
    commit({ ...draft, look, brand: { ...draft.brand, accent } }, { label: 'Accent', burst })
  }
  // THEME DRAFTS: several themes over the same pages. A switch is one undo step; when the theme differs the element
  // positions reset to that theme's layout (Undo restores them), exactly as picking a theme does.
  const [draftError, setDraftError] = useState('')
  const draftList = themeDrafts(draft)
  const activeDraftId = activeThemeDraftId(draft)
  const liveDraftId = liveThemeDraftId(draft, persisted.published)
  function withLayoutReset(next: WebsiteSnapshot): WebsiteSnapshot {
    return next.theme === draft.theme ? next : { ...next, pages: next.pages.map((item) => ({ ...item, doc: resetDocumentPlacements(item.doc) })) }
  }
  function changeDrafts(result: { ok: true; snapshot: WebsiteSnapshot } | { ok: false; error: string }, label: string, message: string) {
    if (!result.ok) { setDraftError(result.error); return }
    setDraftError('')
    commit(withLayoutReset(result.snapshot), { label })
    say(message)
  }
  async function previewKitChoice(id: string): Promise<KitChanges | string> {
    const [{ loadKit }, { kitChanges }] = await Promise.all([import('@/lib/sites/kits/registry'), import('@/lib/sites/kits/apply')])
    const kit = await loadKit(id)
    return kit ? kitChanges(latest.current, kit) : 'That kit could not be loaded. Try again.'
  }
  async function applyKitChoice(id: string, mode: KitApplyMode): Promise<string> {
    const [{ loadKit }, { applyKit }] = await Promise.all([import('@/lib/sites/kits/registry'), import('@/lib/sites/kits/apply')])
    const kit = await loadKit(id)
    if (!kit) return 'That kit could not be loaded. Try again.'
    // The Space's features (LIVE-4934): a kit leaves out the sections for rows the Space does not have yet.
    const result = applyKit(latest.current, kit, mode, (type) => config.components[type]?.defaultProps as Record<string, unknown> | undefined, metadata?.siteHas as SiteHasRows | undefined)
    if (!result.ok) return result.error
    const themeChanged = kit.theme !== latest.current.theme
    commit(themeChanged ? { ...result.snapshot, look: undefined, pages: result.snapshot.pages.map((item) => ({ ...item, doc: resetDocumentPlacements(item.doc) })) } : result.snapshot, { label: `Applied the ${kit.label} kit` })
    say(`${kit.label} kit applied`)
    return mode === 'theme' ? 'Theme applied. Undo takes it back.' : 'Kit applied. Rewrite the sample words, then publish. Undo takes it back.'
  }
  function newPage(template: string) {
    const label = pageName.trim()
    if (!label) return
    if (draft.pages.length >= 30) { setError('This website already has 30 pages. Remove a page before adding another.'); return }
    const slug = slugify(label).slice(0, 64).replace(/-+$/, '')
    if (!slug || draft.pages.some((p) => p.slug === slug) || RESERVED_WEBSITE_SLUGS.has(slug)) { setError('Choose a page name that is not already used.'); return }
    const sections = websiteTemplateSections(draft.theme, template)
    let doc: Data = { root: {}, content: [] }
    for (const section of sections) {
      const added = addBlock(doc, config, section.type)
      doc = added.id && section.props ? updateBlockPropsDeep(added.data, config, added.id, section.props) : added.data
    }
    if (doc.content[0]) doc.content[0] = { ...doc.content[0], props: { ...doc.content[0].props, title: label } }
    commit({ ...draft, pages: [...draft.pages, { slug, label, doc, seo: { title: '', description: '' }, comments: [] }] }, { label: `Added page ${label}` })
    setPageName(''); setError(''); setModal(null); pickPage(slug)
  }
  function addComment() {
    if (!comment.trim() || !selectedId) return
    if (page.comments.length >= 100) { setError('This page has reached its 100-comment limit.'); return }
    const added = { id: crypto.randomUUID(), blockId: selectedId, x: pinPosition?.blockId === selectedId ? pinPosition.x : 0.5, y: pinPosition?.blockId === selectedId ? pinPosition.y : 0.5, text: comment.trim().slice(0, 2000), author, createdAt: new Date().toISOString(), resolved: false }
    commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, comments: [...p.comments, added] } : p) }); setComment(''); setPinPosition(null)
  }
  function replyToComment(id: string) {
    const body = replies[id]?.trim()
    if (!body) return
    const reply = { id: crypto.randomUUID(), body: body.slice(0, 2000), author, createdAt: new Date().toISOString() }
    commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, comments: p.comments.map((c) => c.id === id && (c.replies?.length ?? 0) < 100 ? { ...c, replies: [...(c.replies ?? []), reply] } : c) } : p) })
    setReplies((previous) => ({ ...previous, [id]: '' }))
  }
  // Clear the layout card when switching tools. The writing coach itself
  // only asks questions about the selected text.
  function startCoaching(text = request, prefer?: string[]) {
    if (asking || !text.trim()) return
    setLayoutProposal(null)
    void askVera(text, prefer)
  }
  async function askVera(text = request, prefer?: string[]) {
    if (text.trim().startsWith('/')) { setRequest(''); insert(page.doc.content.length); return }
    if (!text.trim() || asking) return
    setVeraStatus(''); setCoachingQuestions([]); setRequest('')
    const selection = textSelection?.blockId === selectedId ? textSelection : null
    const preferred = prefer && selected ? prefer.find((key) => typeof selected.props[key] === 'string' && (selected.props[key] as string).trim() && ['text', 'textarea'].includes(String(config.components[selected.type]?.fields?.[key]?.type))) : undefined
    const field = selection?.field ?? preferred ?? (selected && Object.entries(config.components[selected.type]?.fields ?? {}).find(([k, f]) => (f.type === 'textarea' || f.type === 'text') && typeof selected.props[k] === 'string' && selected.props[k].length > 30)?.[0])
    if (!selected || !selectedId || !field) { setVeraStatus('Select a section with text first. I can help you review it in your own words.'); return }
    if (!onPropose) { setVeraStatus('Vera is not connected for this website yet.'); return }
    setAsking(true)
    try {
      const path = selection?.path ?? []
      const before = inlineFieldValue(selected.props, { field, path, start: 0, end: 0 })
      const result = await onPropose(text, before)
      if (result.ok) setCoachingQuestions(websiteCoachingQuestions(result.promptIds))
      else setVeraStatus(result.error)
    } catch { setVeraStatus('Vera could not reply. Try again in a moment.') }
    finally { setAsking(false) }
  }

  // The theme editor's controls: drawn from the registry and this theme's manifest. A theme that has declared no dial
  // beyond the four above (every theme until it is converted) draws nothing here, so its editor is unchanged.
  const themeUi = themeEditor(lookStyle.theme, WEBSITE_THEME_LABEL[draft.theme])
  const { accent: _ownAccent, ...ownDials } = siteDials({ ...lookStyle, dials: undefined }, themeUi.own)
  const { accent: dialAccent, ...nowDials } = siteDials(lookStyle, themeUi.own)
  void _ownAccent
  const accentInLooks = themeUi.looks.some((look) => 'accent' in look.dials)
  const dialOwn: Record<string, string> = { ...THEME_LOOK[lookStyle.theme], ...ownDials, ...(accentInLooks ? { accent: '' } : {}) }
  const dialNow: Record<string, string> = { ...siteLook(lookStyle), ...nowDials, ...(accentInLooks ? { accent: dialAccent ?? '' } : {}) }
  const dialIds = themeUi.dials.map((d) => d.id)
  // VERA'S STYLE MENU (LIVE-2098): exactly what the Style panel offers this theme, the four global styles and every
  // dial the theme declares, its named accents and its Looks. Vera can only pick from it; nothing else is storable.
  const veraStyleMenu: WebsiteVeraStyleMenu = {
    dials: [
      ...(Object.keys(SITE_LOOK_OPTIONS) as SiteLookKey[]).map((key) => ({ id: key as string, label: LOOK_LABEL[key], options: SITE_LOOK_OPTIONS[key].map((o) => ({ id: o.id, label: o.label })), current: dialNow[key] ?? '', own: dialOwn[key] ?? '' })),
      ...themeUi.dials.filter((d) => (d.id !== 'accent' || accentInLooks) && d.options.length > 0 && !(d.id in SITE_LOOK_OPTIONS)).map((d) => ({ id: d.id, label: d.label, options: d.options.map((o) => ({ id: o.id, label: o.label })), current: dialNow[d.id] ?? '', own: dialOwn[d.id] ?? '' })),
    ],
    accents: themeAccents(draft.theme).map((a) => ({ id: a.id, label: a.label })),
    accent: dialAccent ?? null,
    looks: themeUi.looks.filter((l) => l.id !== 'own').map((l) => ({ id: l.id, label: l.label, dials: l.dials })),
    // LIVE-2135: the sections the Add tab offers on this page now (a block at its per-page cap is left out).
    sections: [...new Map(groups.flatMap((g) => g.items).filter((c) => !c.disabled).map((c) => [c.type, { type: c.type, label: c.label }])).values()].slice(0, 80),
    // LIVE-2162: each section's own design options on this page (a card's Accent surface, a title's alignment), read
    // from the block config, so she can pick only what the section's own panel offers.
    options: websiteVeraBlockOptions(page.doc, config),
  }
  async function takeShot(file: File | null) {
    if (!file) return
    const selection = ++shotSelection.current
    setShot(null)
    setShotPreparing(true)
    setLayoutProposal(null)
    setCoachingQuestions([])
    setVeraStatus('Preparing your screenshot…')
    const taken = await veraScreenshotFrom(file)
    if (selection !== shotSelection.current) return
    setShotPreparing(false)
    if (taken.ok) { setShot(taken.dataUrl); setVeraStatus('Vera will look at your screenshot with your next ask.') }
    else setVeraStatus(taken.error)
  }
  // THE VERA BAR'S ROUTER (LIVE-2097): a typed ask with no text selected is about the page's STRUCTURE and goes to
  // the layout proposal; selected text (and every chip) stays on the questions-only coaching path in askVera.
  function submitVera() {
    if (shotPreparing) return
    const text = request
    if (!onLayout || text.trim().startsWith('/') || (!shot && textSelection && textSelection.blockId === selectedId)) { startCoaching(); return }
    if ((!text.trim() && !shot) || asking) return
    setVeraStatus(''); setCoachingQuestions([]); setRequest(''); setLayoutProposal(null)
    void askLayout(text.trim() || 'Look at my screenshot. What is off, and which design choices would fix it?')
  }
  async function askLayout(text: string) {
    if (!onLayout) return
    setAsking(true)
    try {
      const slug = page.slug
      const menu = veraStyleMenu
      // LIVE-2110: what she may know to answer a question: counts and labels about this draft, never its words.
      // LIVE-2162: the screenshot rides this one ask with the facts and is let go once sent.
      const facts = { ...websiteVeraFacts({ draft: latest.current, published: persisted.published, scheduledAt: persisted.scheduled?.at ?? null, pageInView: page.label, themeLabel: THEME_DRAFT_NAME[latest.current.theme], config }), ...(shot ? { screenshot: shot } : {}) }
      setShot(null)
      const result = await onLayout(text, websiteVeraOutline(page.doc, config), menu, facts)
      if (!result.ok) { setVeraStatus(result.error); return }
      // The reply crossed the network: parse it again against THIS page's own sections before showing a line.
      const current = latest.current.pages.find((p) => p.slug === slug)
      const ids = new Set((current?.doc.content ?? []).map((block) => String(block.props.id ?? '')))
      const parsed = parseWebsiteVeraLayout({ changes: result.changes }, ids, menu)
      const refused = [...new Set([...(Array.isArray(result.refused) ? result.refused.filter((r): r is string => typeof r === 'string').slice(0, 12) : []), ...parsed.refused])]
      const note = typeof result.note === 'string' ? result.note.slice(0, 500) : ''
      if (!parsed.changes.length && !refused.length) { setVeraStatus(note || 'Vera had no change for that. Try naming the section or the style.'); return }
      setLayoutProposal({ context: reviewContext, slug, menu, note, changes: parsed.changes, ticked: parsed.changes.map(() => true), refused })
    } catch { setVeraStatus('Vera could not reply. Try again in a moment.') }
    finally { setAsking(false) }
  }
  function applyLayout() {
    if (!layoutProposal) return
    if (latest.current !== draft) { setLayoutProposal(null); setVeraStatus(outdatedReview); return }
    if (layoutProposal.slug !== page.slug) { setLayoutProposal(null); setVeraStatus('That proposal was for another page. Ask again here.'); return }
    const chosen = layoutProposal.changes.filter((_, i) => layoutProposal.ticked[i])
    const { doc, results: sectionResults } = applyWebsiteVeraLayout(page.doc, config, chosen)
    const style = websiteVeraStylePatch(veraStyleMenu, chosen)
    const results = [...sectionResults, ...style.results]
    const applied = results.filter((r) => r.ok).length
    // ONE undo step for the whole proposal: when style lines are ticked, the page's sections and the draft's style
    // move together in one commit. Style lines are checked again against the theme the draft wears NOW.
    const label = `Vera: ${applied} ${applied === 1 ? 'change' : 'changes'}`
    if (applied && style.results.some((r) => r.ok)) commit({ ...withPageDoc(latest.current, doc), look: lookWith(style.patch, style.drop) }, { label })
    else if (applied) updateDoc(doc, { label: `Vera: ${applied} layout ${applied === 1 ? 'change' : 'changes'}` })
    setLayoutProposal(null)
    const missed = results.filter((r) => !r.ok).map((r) => r.line)
    // Say what changed in the line's own words (LIVE-3118), never a bare count, and say plainly when nothing did.
    const done = results.filter((r) => r.ok).map((r) => r.line)
    setVeraStatus([applied ? `Done: ${done.join('. ')}. Undo puts it back.` : 'Nothing on the page changed.', ...missed].join(' '))
    if (FQ_EDITOR && applied) say(`Vera applied ${applied} ${applied === 1 ? 'change' : 'changes'} to your draft`)
  }
  function toggleLayoutLine(index: number) {
    setLayoutProposal((p) => p && { ...p, ticked: p.ticked.map((t, i) => (i === index ? !t : t)) })
  }
  // THE GHOST PREVIEW (LIVE-2141): while it is on, the canvas draws the ticked section lines read-only. It lives on
  // the proposal, so dismissing, applying or a new ask turns it off; nothing reaches the draft until Apply.
  const ghost = layoutProposal?.preview && layoutProposal.slug === page.slug ? websiteVeraGhost(page.doc, config, layoutProposal.changes, layoutProposal.ticked) : null
  const toggleGhost = () => setLayoutProposal((p) => p && { ...p, preview: !p.preview })
  const ghostBanner = ghost && <div className="vera-ghost" role="status"><span>{`Previewing ${ghost.changed} ${ghost.changed === 1 ? 'change' : 'changes'} from Vera. Nothing is on your draft yet.`}{ghost.styleLines > 0 && ' Style changes show once you apply them.'}</span><button type="button" className={FQ_EDITOR ? 'btn sm txt' : 'we-action txt sm'} onClick={toggleGhost}>Back to your page</button></div>
  const layoutLines = layoutProposal && layoutProposal.slug === page.slug ? layoutProposal.changes.map((change, i) => ({ line: describeWebsiteVeraChange(change, page.doc, config, layoutProposal.menu), ticked: layoutProposal.ticked[i] })) : null

  function openChrome(area: 'header' | 'footer') { setTextSelection(null); setSelectedId(null); setPanel(area); openRight() }
  function movePage(direction: -1 | 1) {
    const index = draft.pages.indexOf(page), target = index + direction
    if (page.slug === 'home' || target < 1 || target >= draft.pages.length) return
    const pages = [...draft.pages]; [pages[index], pages[target]] = [pages[target], pages[index]]
    commit({ ...draft, pages }, { label: 'Reordered pages' })
  }
  function focusLayer(from: HTMLElement, id: string) {
    const row = Array.from(from.ownerDocument.querySelectorAll<HTMLElement>('[data-layer-id]')).find((el) => el.dataset.layerId === id)
    if (row) { setLayerFocus(id); row.focus() }
  }
  /** The Layers tree's keys, on the list around the rows (PROG-E6 item 6, layer-focus.ts): Alt and an arrow
   *  moves the focused block, plain arrows, Home and End walk the tree, and the row shortcuts act. */
  function onLayersKey(event: React.KeyboardEvent<HTMLDivElement>) {
    const row = (event.target as HTMLElement).closest<HTMLElement>('[data-layer-id]')
    const id = row?.dataset.layerId
    if (!row || !id || event.defaultPrevented) return
    const plan = planLayerKey(layerRows, id, Number(row.dataset.layerDepth) || 0, event)
    if (!plan) return
    event.preventDefault()
    if (plan.kind === 'move') {
      // Past the first or last place of its column, a block crosses into the next section with columns (LIVE-4930).
      const across = layerSectionTarget(outline, id, plan.direction)
      if (across) { updateDoc(moveBlockTo(page.doc, config, id, across), { label: 'Moved to another section' }); requestAnimationFrame(() => focusLayer(row, id)) }
      else updateDoc(nudgeBlock(page.doc, config, id, plan.direction), { label: 'Reordered sections' })
    }
    else if (plan.kind === 'column') { const target = layerColumnTarget(outline, id, plan.direction); if (target) { updateDoc(moveBlockTo(page.doc, config, id, target), { label: 'Moved to another column' }); requestAnimationFrame(() => focusLayer(row, id)) } }
    else if (plan.kind === 'focus') focusLayer(row, plan.id)
    else { action(id, plan.shortcut); const next = plan.refocus; if (next) { setLayerFocus(next); requestAnimationFrame(() => focusLayer(row, next)) } }
  }
  /** A drop on a column's label lands at the end of that column, so an empty column, or the end of a full
   *  one, takes a block dragged across from another (PROG-E6). */
  function dropIntoSlot(event: React.DragEvent, parentId: string, slotKey: string, index: number) {
    event.preventDefault(); event.stopPropagation(); setDropId(null)
    const id = event.dataTransfer.getData('text/plain')
    if (id && id !== parentId && findBlockDeep(page.doc, config, id)) updateDoc(moveBlockTo(page.doc, config, id, { parentId, slotKey, index }), { label: 'Moved to another column' })
  }
  /** The touch drag's drop, on the same target the mouse drop on that row or column label uses. */
  function dropLayer(id: string, target: LayerDropTarget, key: string) {
    if (findBlockDeep(page.doc, config, id)) updateDoc(moveBlockTo(page.doc, config, id, target), { label: key.includes(':') ? 'Moved to another column' : 'Reordered sections' })
  }
  function renderLayers(nodes: OutlineNode[], parentId: string | null = null, slotKey: string | null = null, depth = 0): ReactNode {
    return nodes.map((node, index) => <div key={node.id} {...layerDropAttrs(node.id, { parentId, slotKey, index })} data-dragging={layerTouch.dragging === node.id || undefined} draggable onDragStart={(event) => { event.stopPropagation(); event.dataTransfer.effectAllowed = 'move'; event.dataTransfer.setData('text/plain', node.id) }} onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); if (dropId !== node.id) setDropId(node.id) }} onDragEnd={() => setDropId(null)} onDrop={(event) => { event.preventDefault(); event.stopPropagation(); setDropId(null); const id = event.dataTransfer.getData('text/plain'); if (id !== node.id && findBlockDeep(page.doc, config, id)) updateDoc(moveBlockTo(page.doc, config, id, { parentId, slotKey, index }), { label: 'Reordered sections' }) }}>
      {FQ_EDITOR
        ? <button type="button" className={`row${on(selectedId === node.id)}${dropId === node.id ? ' drop-before' : ''}${depth === 0 && sectionDeviceLayout(page.doc, node.id, device).hidden ? ' off' : ''}`} style={{ paddingLeft: 8 + depth * 14 }} aria-pressed={selectedId === node.id} aria-keyshortcuts={LAYER_KEYSHORTCUTS} data-layer-id={node.id} data-layer-depth={depth} tabIndex={layerStop === node.id ? 0 : -1} title="Drag, or press Alt and an arrow key, to move. Arrows walk the layers." onFocus={() => setLayerFocus(node.id)} onClick={() => select(node.id)}><span className="grip" aria-hidden>⋮⋮</span><span className="ic"><FqIcon name={editorBlockMeta(config, node.type).icon} /></span><span className="t">{node.label}{node.summary && node.summary !== node.label && <small>{node.summary}</small>}</span>{editorBlockMeta(config, node.type).live ? <span className="meta">Live</span> : depth === 0 && <span className="meta">{index + 1}</span>}</button>
        : (() => { const block = findBlockDeep(page.doc, config, node.id); const hidden = !!block && depth === 0 && !!sectionDeviceLayout(page.doc, node.id, device).hidden; return <button type="button" className="we-row we-layer" data-off={hidden || undefined} style={depth ? { paddingLeft: 8 + depth * 14 } : undefined} aria-pressed={selectedId === node.id} aria-keyshortcuts={LAYER_KEYSHORTCUTS} data-layer-id={node.id} data-layer-depth={depth} tabIndex={layerStop === node.id ? 0 : -1} onFocus={() => setLayerFocus(node.id)} onClick={() => select(node.id)}><i className="we-row-ic"><SectionIcon type={node.type} /></i><b className="we-row-t"><span>{node.label}</span><small>{sectionLine((block?.props ?? {}) as Record<string, unknown>, node.summary)}</small></b><em className="we-row-meta">{/^(Space|Live)/.test(node.type) || /Events|Circles|Tiers/.test(node.type) ? 'Live' : depth === 0 ? index + 1 : ''}</em><span className="we-grip" aria-hidden>⋮⋮</span></button> })()}
      {node.id === selectedId && railEls.length > 0 && <div className={k('we-layer-els')} role="group" aria-label={`${node.label}: elements`} onDragStart={(event) => { event.preventDefault(); event.stopPropagation() }}>{railEls.map((el) => <button key={el.name} type="button" draggable={false} className={FQ_EDITOR ? `row el${on(activeEl === el.name)}` : 'we-row we-layer we-layer-el'} style={{ paddingLeft: (FQ_EDITOR ? 8 : 20) + (depth + 1 + el.depth) * 14 }} aria-pressed={activeEl === el.name} data-layer-el={el.name} title={`Show ${el.label} on the page`} onClick={() => pickLayerElement(node.id, el.name)}>{FQ_EDITOR ? <><span className="ic"><FqIcon name={EL_ICON[el.kind]} /></span><span className="t">{el.label}</span></> : <b className="we-row-t"><span>{el.label}</span></b>}</button>)}</div>}
      {node.slots.map((slot) => { const dropKey = `${node.id}:${slot.key}`; return <div key={slot.key}><span {...layerDropAttrs(dropKey, { parentId: node.id, slotKey: slot.key, index: slot.children.length })} className={`${k('we-layer-slot')}${dropId === dropKey ? ' we-layer-drop' : ''}`} style={{ paddingLeft: 24 + depth * 14 }} onDragOver={(event) => { event.preventDefault(); event.stopPropagation(); if (dropId !== dropKey) setDropId(dropKey) }} onDragLeave={() => setDropId(null)} onDrop={(event) => dropIntoSlot(event, node.id, slot.key, slot.children.length)}>{slot.label}{slot.children.length === 0 && <small className="we-layer-empty"> · Empty. Drag a block here.</small>}</span>{renderLayers(slot.children, node.id, slot.key, depth + 1)}</div> })}
    </div>)
  }
  const blockTile = (c: (typeof groups)[number]['items'][number]) => {
    const ig = infographicRow(c.type)
    return ig
      ? <button key={c.type} type="button" className="row" disabled={c.disabled} title={c.disabled ? c.reason : undefined} onClick={() => pickBlock(c.type)}><span className="ic"><FqIcon name={ig.icon} /></span><span className="t">{ig.label}<small>{ig.line}</small></span></button>
      : <button key={c.type} type="button" className="blk" disabled={c.disabled} title={c.disabled ? c.reason : undefined} onClick={() => pickBlock(c.type)}><span className="th" aria-hidden><i className="a s" /><i className="w" /><i /></span>{c.label.replace(' (all themes)', '')}<small>{editorBlockMeta(config, c.type).live ? 'From your Space' : 'Editable'}</small></button>
  }
  const palette = FQ_EDITOR ? <>
    <label className="search"><FqIcon name="search" /><span className="sr-only">Search blocks</span><Input placeholder="Search blocks" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
    {insertAt !== null && <div className="note">Adding at position <b>{insertAt + 1}</b>. Pick a block.</div>}
    {!filter && addTabs.length > 1 && <div className="seg wrap" role="tablist" aria-label="What to add">{addTabs.map(({ tab: t }) => <button type="button" role="tab" key={t} aria-selected={shownAddTab === t} className={on(shownAddTab === t).trim() || undefined} onClick={() => setAddTab(t)}>{t}</button>)}</div>}
    {addTabs.filter((t) => filter || t.tab === shownAddTab).map((t) => <div key={t.tab} role={filter ? undefined : 'tabpanel'} aria-label={filter ? undefined : t.tab}>
      {!filter && t.tab === 'Infographics' && onDraftInfographic && <div className="note"><b>Draft one from your words</b><p>Paste your notes and numbers. Vera picks a chart and lays them out. Any number not in your notes is left for you to fill.</p><Textarea aria-label="Your notes for Vera" rows={4} maxLength={4000} value={igNotes} onChange={(e) => setIgNotes(e.target.value)} placeholder={'We held 48 gatherings this year\n312 people came\n9 Circles meet every week'} /><button type="button" className="row" disabled={igBusy || igNotes.trim().length < 12} onClick={() => void draftInfographic()}><span className="ic"><FqIcon name="vera" /></span><span className="t">{igBusy ? 'Vera is laying it out' : 'Lay it out'}</span></button></div>}
      {!filter && t.tab === 'Infographics' && addPresets.length > 0 && <div><div className="cap">Ready-made sets</div>{addPresets.map((p) => <button key={p.id} type="button" className="row" onClick={() => pickPreset(p)}><span className="ic"><FqIcon name="layers" /></span><span className="t">{p.label}<small>{p.types.map((type) => infographicRow(type)?.label ?? type).join(', ')}</small></span></button>)}</div>}
      {t.groups.map((group) => { const items = group.items.filter((c) => c.label.toLowerCase().includes(filter.toLowerCase())); return items.length ? <div key={group.key}><div className="cap">{group.title}</div>{items.some((c) => infographicRow(c.type)) ? items.map(blockTile) : <div className="blocks">{items.map(blockTile)}</div>}</div> : null })}
    </div>)}
  </> : <>
    <label className="we-field"><span className="sr-only">Filter sections</span><Input variant="seamless" className="we-search" placeholder="Type to filter sections" value={filter} onChange={(e) => setFilter(e.target.value)} /></label>
    {groups.map((group) => <div key={group.key}><div className="we-caption">{group.title}</div>{group.items.filter((c) => c.label.toLowerCase().includes(filter.toLowerCase())).map((c) => <button key={c.type} type="button" className="we-row" disabled={c.disabled} onClick={() => pickBlock(c.type)}><span>{/^(Space|Live)/.test(c.type) ? <Radio size={16} /> : <Plus size={16} />}</span><span>{c.label}</span></button>)}</div>)}
  </>
  // ── FREQUENCY's Site and Theme tabs (Page Editor.html): the design's layout over the REAL settings. Site:
  // this page's search title and description with the design's counters, the website address, and the
  // custom domain the Space has (managed on the Space's website settings; there is no one-click switch for
  // it, so it is a link, not a toggle). Theme: the site themes (Default / Bold / Wildheart, ADR-1748), the
  // brand accent, the font pairing that comes WITH the theme (ADR-1741: no separate font pick), the global
  // styles and the logo. Nothing here is invented: every control writes what DAWN's tabs write.
  const pageState = (slug: string): PageState => !persisted.published?.pages.some((b) => b.slug === slug) ? 'draft' : changedPages.some((p) => p.slug === slug) ? 'changed' : 'live'
  const seoTitle = (value: string) => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, seo: { ...p.seo, title: value } } : p) }, { label: 'Search and sharing', burst: `seo-title:${page.slug}` })
  const seoDescription = (value: string) => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, seo: { ...p.seo, description: value } } : p) }, { label: 'Search and sharing', burst: `seo-description:${page.slug}` })
  const domainHost = domain?.trim().toLowerCase() || null
  const fqSiteTab = <>
    <div className="cap">Search and sharing · {page.label}</div>
    <div className="fld"><label htmlFor={`${uid}-site-title`}>Page title <em>{page.seo.title.length} / {SEO_TITLE_ADVISED}</em></label><Input id={`${uid}-site-title`} className="in" value={page.seo.title} placeholder={`${page.label} | ${brandName}`} maxLength={200} onChange={(e) => seoTitle(e.target.value)} /></div>
    <div className="fld"><label htmlFor={`${uid}-site-description`}>Description <em>{page.seo.description.length} / {SEO_DESCRIPTION_ADVISED}</em></label><Textarea id={`${uid}-site-description`} className="in" value={page.seo.description} maxLength={500} onChange={(e) => seoDescription(e.target.value)} /></div>
    {(page.seo.title.length > SEO_TITLE_ADVISED || page.seo.description.length > SEO_DESCRIPTION_ADVISED) && <p className="note">Search results cut titles past {SEO_TITLE_ADVISED} characters and descriptions past {SEO_DESCRIPTION_ADVISED}.</p>}
    <div className="cap">Address</div>
    <div className="fld"><Input className="in" readOnly aria-label="Website address" value={host} /></div>
    <div className="tg"><span>Custom domain<small>{domainHost ? `${domainHost} · ${domainHost === host.toLowerCase() ? 'connected' : 'waiting to connect'}` : 'Not set up'}</small></span><a className="btn sm" href={`${origin}/spaces/${links.slug}/manage?section=settings#domain`} target="_blank" rel="noreferrer">{domainHost ? 'Manage' : 'Set up'}</a></div>
    <div className="cap">Website</div>
    <button type="button" className="row" onClick={() => openChrome('header')}><span className="ic"><FqIcon name="layers" /></span><span className="t">Header and navigation</span></button>
    <button type="button" className="row" onClick={() => openChrome('footer')}><span className="ic"><FqIcon name="layers" /></span><span className="t">Footer</span></button>
    <button type="button" className="row" onClick={() => setModal('menu')}><span className="ic"><FqIcon name="link" /></span><span className="t">Menu and logo<small>Shared with your Space page</small></span></button>
    <a className="row" href={`${origin}/spaces/${links.slug}`} target="_blank" rel="noreferrer"><span className="ic"><FqIcon name="space" /></span><span className="t">Space home</span></a>
  </>
  // The theme editor's controls: drawn from the registry and this theme's manifest. A theme that has declared no dial
  // beyond the four above (every theme until it is converted) draws nothing here, so its editor is unchanged.
  const themeControlProps = { dials: themeUi.dials, values: dialNow, own: dialOwn, looks: themeUi.looks, accents: themeAccents(draft.theme), accent: dialAccent,
    onChange: (id: string, value: string | null) => changeDials({ [id]: value }),
    onAccent: (value: string | null) => changeDials({ accent: value }),
    onPreset: (look: LookPreset) => changeDials(Object.fromEntries(Object.entries(look.dials).filter(([id, v]) => v !== dialOwn[id])), dialIds.filter((id) => id !== 'accent' || accentInLooks), 'Look'),
    onReset: () => changeDials({}, [...dialIds, 'accent'], 'Style') }
  const themeControls = <ThemeControls {...themeControlProps} variant="panel" />
  const tokenRequest = onTokenRequest ? <TokenRequestPanel onSend={onTokenRequest} /> : null
  // LIVE-2031: the same controls as a compact bar floated over the preview, calling the same handlers (null for a theme with only the legacy dials).
  // LIVE-2616: it sits in the top bar now (Night/Day plus a door to the Theme tab); floated over the canvas it covered the page, and its inline More panel clipped inside the pill.
  const themeBar = hasNewDials(themeUi.dials) && !preview ? <div className={k('we-float-bar')} role="region" aria-label="Quick style"><ThemeControls {...themeControlProps} variant="bar" onMore={() => { setTab('Theme'); openLeft() }} /></div> : null
  const themeFonts = String(canvasVars['--th-display' as keyof React.CSSProperties] ?? '').split(',')[0].replaceAll("'", '')
  const bodyFont = String(canvasVars['--th-body' as keyof React.CSSProperties] ?? '').split(',')[0].replaceAll("'", '')
  const spaceAccent = brandAccent && /^#[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(brandAccent) ? brandAccent : null
  const changeThemeButton = <button type="button" className={k('we-row')} onClick={() => setModal('theme')}><span className={FQ_EDITOR ? 't' : undefined}>Change theme<small>Now wearing {WEBSITE_THEME_LABEL[draft.theme]}. See every theme and its starter kits.</small></span></button>
  const draftsPanel = <ThemeDraftsPanel themes={SITE_THEMES} drafts={draftList} activeId={activeDraftId} liveId={liveDraftId} editorTheme={(id) => EDITOR_THEME[id]} error={draftError}
    onSwitch={(id) => changeDrafts(switchThemeDraft(draft, id), 'Theme draft', 'Showing this theme draft')}
    onAdd={(theme, label, from) => changeDrafts(addThemeDraft(draft, theme, label, from), 'New theme draft', 'Theme draft added')}
    onRename={(id, label) => changeDrafts(renameThemeDraft(draft, id, label), 'Theme draft name', 'Draft renamed')}
    onRemove={(id) => changeDrafts(removeThemeDraft(draft, id, liveDraftId), 'Removed theme draft', 'Draft removed')} />
  const legacyLookKeys = (Object.keys(SITE_LOOK_OPTIONS) as SiteLookKey[]).filter((key) => !(hasNewDials(themeUi.dials) && themeUi.dials.some((d) => d.id === key)))
  // OWN THIS THEME! (LIVE-4241, owner 2026-12-16: "should come up at the final screen for choosing a theme. Make it an
  // upsell."): the buyout for the theme on the draft, under every theme list and on Pick your look. Loaded lazily, so the
  // checkout code stays out of the editor's first bundle; it renders nothing unless the theme is on offer to this Space.
  const themeUpsell = spaceId ? <OwnThisThemeButton spaceId={spaceId} themeId={siteThemeOf(draft.theme)} themeLabel={WEBSITE_THEME_LABEL[draft.theme]} /> : null
  const fqThemeTab = <>
    {draftsPanel}
    <div className="cap">Theme</div>
    {changeThemeButton}
    <button type="button" className="row" onClick={() => setFirstPick(true)}><span className="ic"><FqIcon name="settings" /></span><span className="t">Pick your look<small>Theme, colour, Night or Day and look on one sheet</small></span></button>
    {SITE_THEMES.map((t) => { const theme = EDITOR_THEME[t.id]; return <button type="button" key={t.id} className={`theme${on(draft.theme === theme)}`} aria-pressed={draft.theme === theme} onClick={() => pickTheme(t)}>
      <span className="sw" style={websiteThemeVars(theme)} aria-hidden><i data-swatch="bg" /><i data-swatch="accent" /></span><span><b>{WEBSITE_THEME_LABEL[theme]}</b><small>{t.description}</small></span></button> })}
    {themeUpsell}
    <KitLibrary onApply={applyKitChoice} onPreview={previewKitChoice} suggestedNiche={metadata?.niche as KitNiche | null | undefined} />
    <div className="cap">Accent</div>
    <div className="swatches" role="group" aria-label="Accent">
      <button type="button" className={on(!draft.brand?.accent).trim() || undefined} aria-pressed={!draft.brand?.accent} aria-label="Theme accent" title="Theme accent" data-swatch="theme" onClick={() => setBrandAccent(null)} />
      {spaceAccent && <button type="button" className={on(draft.brand?.accent?.toLowerCase() === spaceAccent.toLowerCase()).trim() || undefined} aria-pressed={draft.brand?.accent?.toLowerCase() === spaceAccent.toLowerCase()} aria-label="Your Space's brand colour" title="Your Space's brand colour" style={{ background: spaceAccent }} onClick={() => setBrandAccent(spaceAccent)} />}
      <label className="swatch-pick" title="Pick a colour"><span className="sr-only">Pick an accent colour</span><Input type="color" value={colorInputValue} onChange={(event) => setBrandAccent(event.target.value, 'accent')} /></label>
    </div>
    <div className="cap">Type</div>
    <div className="row on" role="note"><span className="ic type-aa" aria-hidden>Aa</span><span className="t">{themeFonts}{bodyFont && bodyFont !== themeFonts ? ` + ${bodyFont}` : ''}<small>Comes with the {WEBSITE_THEME_LABEL[draft.theme]} theme</small></span></div>
    {/* LIVE-2616: a theme with dials draws corners, spacing, header and footer in Advanced below (the same look keys), so an
        older Style row only shows for a key the theme's dials leave out; two sets of the same buttons read as two different settings. */}
    {legacyLookKeys.length > 0 && <><div className="cap">Style</div>{legacyLookKeys.map((key) => <div key={key} className="fld"><span className="l">{LOOK_LABEL[key]}</span><div className="seg wrap" role="group" aria-label={LOOK_LABEL[key]}>{SITE_LOOK_OPTIONS[key].map((o) => <button type="button" key={o.id} className={on(siteLook(lookStyle)[key] === o.id).trim() || undefined} aria-pressed={siteLook(lookStyle)[key] === o.id} onClick={() => { const stored = o.id === THEME_LOOK[lookStyle.theme][key] ? null : o.id; setLook(key, stored) }}>{o.label}</button>)}</div></div>)}</>}
    {styleError && <p role="alert" className="note err">{styleError}</p>}
    {themeControls}
    {tokenRequest}
    <div className="cap">Logo</div>{activeLogo && <img className="we-logo-preview" src={activeLogo} alt={`${brandName} logo`} />}
    <div className="acts"><button type="button" className="btn sm" onClick={() => setChoosingLogo(true)}>Change logo</button>{activeLogo && <button type="button" className="btn sm" onClick={() => commit({ ...draft, brand: { ...draft.brand, logo: null } }, { label: 'Logo' })}>Remove logo</button>}</div>
    <div className="note">A theme or style you pick changes this draft only. Visitors see it when you publish. Words and photos stay; blocks take on the new colors and type.</div>
  </>
  // PICK YOUR LOOK (LIVE-2043): the Theme tab's own parts on one sheet, each pick through the Theme tab's own handler.
  // New World offers its five accents as the brand colour (Tide is its own, so it stores nothing); a theme with named
  // accents offers those. Night or Day shows for the themes that carry both registers.
  const selectedPickerAccent = accentInLooks ? websiteBrand.accent : draft.brand?.accent
  const pickAccents: FirstPickAccent[] = draft.theme === 'NewWorld'
    ? Object.entries(NEW_WORLD_ACCENTS).map(([id, a], index) => ({ id, label: a.label, swatch: a.accent, value: index === 0 ? null : a.accent, on: index === 0 ? !draft.brand?.accent || draft.brand.accent.toUpperCase() === a.accent : draft.brand?.accent?.toUpperCase() === a.accent }))
    : themeAccents(draft.theme).map((a) => ({ id: a.id, label: a.label, swatch: a.swatch, value: accentInLooks ? a.id : a.swatch, on: selectedPickerAccent?.toLowerCase() === a.swatch.toLowerCase() }))
  const twoRegisters = lookStyle.theme === 'new-world' || lookStyle.theme === 'services'
  const firstPickSheet = <ThemeFirstPick
    upsell={themeUpsell}
    themes={SITE_THEMES.map((t) => { const theme = EDITOR_THEME[t.id]; return { id: t.id, label: WEBSITE_THEME_LABEL[theme], description: t.description, swatch: websiteThemeVars(theme), on: draft.theme === theme } })}
    onTheme={(id) => { const t = SITE_THEMES.find((x) => x.id === id); if (t) pickTheme(t) }}
    accents={pickAccents}
    onAccent={(value) => accentInLooks ? changeDials({ accent: value }, [], 'Accent') : setBrandAccent(value)}
    register={twoRegisters ? (dialNow.register === 'day' ? 'day' : 'night') : null}
    onRegister={(value) => changeDials({ register: value === dialOwn.register ? null : value })}
    looks={(Object.keys(SITE_LOOK_OPTIONS) as SiteLookKey[]).map((key) => ({ key, label: LOOK_LABEL[key], options: SITE_LOOK_OPTIONS[key].map((o) => ({ id: o.id, label: o.label, on: siteLook(lookStyle)[key] === o.id })) }))}
    onLook={(key, id) => { const look = key as SiteLookKey; setLook(look, id === THEME_LOOK[lookStyle.theme][look] ? null : id) }}
    kits={starterKits(draft.theme, metadata?.niche as KitNiche | null | undefined)}
    preview={<WebsiteCanvas pageSlug={page.slug} doc={page.doc} theme={canvasTheme} danielTyackPreview={spaceSlug === 'danieltyack'} copperArmoryPreview={spaceSlug === 'consciouscopperarmory'} alloyPreview={persisted.published?.theme === 'Alloy'} trySkin={trySheet} register={siteDials(pageLookStyle).register === 'day' ? 'day' : 'night'} device={device} config={config} metadata={metadata} live={live} nav={draft.pages} links={{ ...links, pages: draft.pages.map((p) => p.slug) }} origin={origin} title={page.label} brandName={brandName} logo={activeLogo} brandAccent={activeAccent} themeVars={canvasVars} spaceTheme={render.fonts} selectedId={null} preview comments={[]} chrome={draft.chrome} onSelect={() => {}} onEdit={() => {}} onAction={() => {}} onInsert={() => {}} look={siteLookOverrides(pageLookStyle)} fullFooter={siteLook(pageLookStyle).footer === 'full'} />}
    onOpen={async (kitId) => {
      if (kitId) {
        // A first open replaces the empty starter pages; reopened later, a kit adds its pages beside the owner's.
        const message = await applyKitChoice(kitId, firstOpen ? 'replace' : 'add')
        if (!message.endsWith('Undo takes it back.')) return message
      }
      closeFirstPick()
      return ''
    }}
    onSkip={closeFirstPick} />
  // ── The rail tabs and inspector panels, shared by both designs. Under DAWN the rail tabs are the Site Editor's
  // (LIVE-907); under Frequency, the kit's. Class names go through k() (skin.ts). The handlers are the same either way.
  const pressedChoice = (pressed: boolean) => (FQ_EDITOR ? on(pressed).trim() || undefined : 'we-action secondary')
  const layersTab = FQ_EDITOR
    ? <><div className="cap"><span>Page · {page.label}</span><button type="button" onClick={() => insert(page.doc.content.length)}>+ Add</button></div><button type="button" className={`row chrome${on(panel === 'header')}`} onClick={() => openChrome('header')}><span className="ic"><FqIcon name="layers" /></span><span className="t">Header<small>Logo, menu, button</small></span><span className="meta">Site</span></button>{outline.length ? <div className="we-layer-tree" onKeyDown={onLayersKey} {...layerTouch.handlers}>{renderLayers(outline)}</div> : <div className="note"><b>This page is empty.</b> Add a section to start, or pick one from the Add tab.</div>}<button type="button" className={`row chrome${on(panel === 'footer')}`} onClick={() => openChrome('footer')}><span className="ic"><FqIcon name="layers" /></span><span className="t">Footer<small>Tagline, address, links</small></span><span className="meta">Site</span></button></>
    : <><div className="we-caption"><span>Page · {page.label}</span><button type="button" onClick={() => insert(page.doc.content.length)}>+ Add</button></div><button type="button" className="we-row we-chrome-row" aria-pressed={panel === 'header'} onClick={() => openChrome('header')}><i className="we-row-ic"><Lock size={15} aria-hidden /></i><b className="we-row-t"><span>Header</span><small>Logo, menu, button</small></b><em className="we-row-meta">Site</em></button><div className="we-layer-tree" onKeyDown={onLayersKey} {...layerTouch.handlers}>{renderLayers(outline)}</div><button type="button" className="we-row we-chrome-row" aria-pressed={panel === 'footer'} onClick={() => openChrome('footer')}><i className="we-row-ic"><Lock size={15} aria-hidden /></i><b className="we-row-t"><span>Footer</span><small>Address, links</small></b><em className="we-row-meta">Site</em></button></>
  const pagesTab = FQ_EDITOR
    ? <><div className="cap">{draft.pages.length} {draft.pages.length === 1 ? 'page' : 'pages'}<button type="button" disabled={draft.pages.length >= 30} onClick={() => setModal('templates')}>+ New page</button></div>{draft.pages.map((p) => { const state = pageState(p.slug); return <button type="button" className={`row${on(p.slug === page.slug)}`} key={p.slug} aria-current={p.slug === page.slug} onClick={() => pickPage(p.slug)}><span className="ic"><FqIcon name="page" /></span><span className="t">{p.label}<small>/{p.slug === 'home' ? '' : p.slug} · {PAGE_STATE_LABEL[state]}</small></span><span className={`dot ${state}`} aria-hidden /></button> })}
      <button type="button" className="row" onClick={() => { setPanel('page'); setRight(true) }}><span className="ic"><FqIcon name="settings" /></span><span className="t">Page settings<small>Name, page theme, order</small></span></button>
      <button type="button" className={`row${on(panel === 'content')}`} onClick={() => { setPanel('content'); setRight(true) }}><span className="ic"><FqIcon name="layers" /></span><span className="t">Shared content<small>Facts your sections share</small></span></button>
      <div className="cap">Start from</div>{WEBSITE_PAGE_TEMPLATES.map(({ name, description }) => <button type="button" key={name} className="row" disabled={draft.pages.length >= 30} onClick={() => setModal('templates')}><span className="ic"><FqIcon name="plus" /></span><span className="t">{name}<small>{description}</small></span></button>)}</>
    : <><div className="we-caption"><span>{draft.pages.length} {draft.pages.length === 1 ? 'page' : 'pages'}</span><button type="button" disabled={draft.pages.length >= 30} onClick={() => setModal('templates')}>+ New page</button></div>{draft.pages.map((p) => { const live = persisted.published?.pages.some((b) => b.slug === p.slug); const changed = changedPages.includes(p); return <button type="button" className="we-row" key={p.slug} aria-current={p.slug === page.slug} onClick={() => pickPage(p.slug)}><i className="we-row-ic"><FileText size={16} aria-hidden /></i><b className="we-row-t"><span>{p.label}</span><small>/{p.slug === 'home' ? '' : p.slug}</small></b><em className="we-row-meta"><i className="we-dot" data-tone={!live ? 'new' : changed ? 'draft' : 'live'} aria-hidden />{!live ? 'Draft' : changed ? 'Draft changes' : 'Published'}</em></button> })}
      <button type="button" className="we-row" disabled={draft.pages.length >= 30} onClick={() => setModal('templates')}><Plus size={15} />New page</button><button type="button" className="we-row" onClick={() => { setPanel('page'); setRight(true) }}><Settings2 size={15} />Page settings</button>
      <div className="we-caption">Site</div><a className="we-row" href={`https://${host}/`} target="_blank" rel="noreferrer"><Globe size={15} />{host}</a><button type="button" className="we-row" onClick={() => { setPanel('seo'); setRight(true) }}><Search size={15} />SEO and sharing</button><button type="button" className="we-row" onClick={() => { setPanel('content'); setRight(true) }}><Settings2 size={15} />Shared content</button></>
  const siteTab = FQ_EDITOR ? fqSiteTab : <><div className="we-caption">Website settings</div><button type="button" className="we-row" onClick={() => openChrome('header')}>Header and navigation</button><button type="button" className="we-row" onClick={() => openChrome('footer')}>Footer</button><button type="button" className="we-row" onClick={() => { setTab('Theme'); setLeft(true) }}>Theme and logo</button><button type="button" className="we-row" onClick={() => { setPanel('page'); setRight(true) }}>Page settings</button><button type="button" className="we-row" onClick={() => { setPanel('seo'); setRight(true) }}>SEO and sharing</button><a className="we-row" href={`https://${host}/`} target="_blank" rel="noreferrer">Open live website</a><a className="we-row" href={`${origin}/spaces/${links.slug}`} target="_blank" rel="noreferrer">Space home</a></>
  const themeTab = FQ_EDITOR ? fqThemeTab : <>{draftsPanel}<div className="we-caption">Theme</div>{changeThemeButton}{SITE_THEMES.map((t) => { const theme = EDITOR_THEME[t.id]; return <button type="button" key={t.id} className="we-theme-card" aria-pressed={draft.theme === theme} onClick={() => pickTheme(t)}>
      <span className="we-theme-swatch" style={websiteThemeVars(theme)}><i style={{ background: 'var(--ed-chrome)' }} /><i style={{ background: 'var(--th-bg)' }}><b /></i></span><span><strong>{WEBSITE_THEME_LABEL[theme]}</strong><small>{t.description}</small></span>
      </button> })}
      {themeUpsell}
      <KitLibrary onApply={applyKitChoice} onPreview={previewKitChoice} suggestedNiche={metadata?.niche as KitNiche | null | undefined} />
      {/* GLOBAL STYLES (ADR-1728): the same setting Identity and branding edits, live at once. */}
      <div className="we-caption">Global styles</div>{(Object.keys(SITE_LOOK_OPTIONS) as SiteLookKey[]).map((key) => <div key={key} className="we-field">{LOOK_LABEL[key]}<div className="we-choice-row" role="group" aria-label={LOOK_LABEL[key]}>{SITE_LOOK_OPTIONS[key].map((o) => <button type="button" key={o.id} className="we-action secondary" aria-pressed={siteLook(lookStyle)[key] === o.id} onClick={() => { const stored = o.id === THEME_LOOK[lookStyle.theme][key] ? null : o.id; setLook(key, stored) }}>{o.label}</button>)}</div></div>)}
      {styleError && <p role="alert" className="we-note">{styleError}</p>}
      {themeControls}
      {tokenRequest}
      <div className="we-caption">Logo</div>{activeLogo && <img className="we-logo-preview" src={activeLogo} alt={`${brandName} logo`} />}
      <div className="we-actions"><button type="button" className="we-action secondary" onClick={() => setChoosingLogo(true)}>Change logo</button>{activeLogo && <button type="button" className="we-action secondary" onClick={() => commit({ ...draft, brand: { ...draft.brand, logo: null } })}>Remove logo</button>}</div>
      <div className="we-caption">Brand accent</div><label className="we-field">Accent color<Input variant="seamless" type="color" value={colorInputValue} onChange={(event) => setBrandAccent(event.target.value)} /></label><button type="button" className="we-action secondary" onClick={() => setBrandAccent(null)}>Use theme accent</button><div className="we-swatch-list"><span className="we-swatch" style={{ background: 'var(--th-accent)' }} /><span className="we-swatch" style={{ background: 'var(--th-season)' }} /><span className="we-swatch" style={{ background: 'var(--th-text)' }} /></div>
      <div className="we-caption">Type</div>{['display', 'body', 'mono'].map((role) => <div className="we-note" key={role} style={canvasVars}>{role}<strong className="we-type-sample" data-role={role}>{String(canvasVars[`--th-${role}` as keyof React.CSSProperties]).split(',')[0].replaceAll("'", '')}</strong></div>)}
      <div className="we-note">The editor wears the theme it edits. The theme and global styles change your live site as soon as you pick them, here or in Identity and branding. Words and photos stay; blocks take on the new colors and type. Switching themes resets element positions to the new layout; Undo restores them.</div></>
  const railBody = <>
    {tab === 'Pages' && pagesTab}
    {tab === 'Layers' && layersTab}
    {tab === 'Add' && palette}
    {tab === 'Site' && siteTab}
    {tab === 'Theme' && themeTab}
  </>
  const inspectorTitle = panel === 'comments' ? 'Comments' : panel === 'content' ? 'Shared content' : panel === 'seo' ? 'SEO and sharing' : panel === 'header' ? 'Header and navigation' : panel === 'footer' ? 'Footer' : panel === 'page' ? 'Page settings' : selected ? config.components[selected.type]?.label ?? selected.type : 'Page'
  const inspectorScope = panel === 'header' || panel === 'footer' ? 'All pages and devices' : panel !== 'inspect' ? 'This page' : device === 'phone' ? 'Phone only' : device === 'tablet' ? 'Tablet only' : 'All devices'
  // Frequency's inspector tab: Notes IS the comments panel; the others split the section inspector.
  const shownTab: InspectorTab = panel === 'comments' ? 'notes' : inspectorTab === 'notes' ? 'content' : inspectorTab
  const inspectorBody = <>
    {!!error && <div className={k('we-error')} role="alert">{error}{status === 'error' && <button type="button" className={k('we-row')} onClick={() => void save()}>Retry save</button>}{status === 'conflict' && <button type="button" className={k('we-row')} onClick={() => window.location.reload()}>Reload newer draft</button>}</div>}
    {kitSelected && panel === 'inspect' ? <KitSectionInspector key={`${kitSelected}:${device}`} sectionKey={kitSelected} doc={kitDoc} device={device} elements={railEls} element={activeEl} onPick={(name) => pickLayerElement(kitSelected, name)} onDisplay={(value) => updateKitDisplay(kitSelected, value)} /> : <>{panel === 'inspect' && (selected ? <WebsiteInspector key={`${page.slug}:${selectedId}`} part={FQ_EDITOR ? (shownTab === 'notes' ? 'content' : shownTab) : undefined} tab={FQ_EDITOR ? undefined : inspTab} metadata={metadata} sourceSettingsHref={`${origin}/spaces/${links.slug}/settings/${selected.type === 'RoleShop' ? 'shop' : selected.type === 'SpaceOfferings' || selected.props.source === 'offerings' ? 'offerings' : /Events/.test(selected.type) || selected.props.source === 'events' ? 'calendar' : selected.props.source === 'memberships' ? 'memberships' : selected.props.source === 'tickets' ? 'tickets' : ''}`} config={config} block={selected} doc={page.doc} device={device} element={activeEl ? { name: activeEl, label: railEls.find((el) => el.name === activeEl)?.label ?? activeEl } : null} focus={textSelection && textSelection.blockId === selectedId ? { field: textSelection.field, path: textSelection.path } : activeEl ? elementFocus(activeEl) : null} onFieldFocus={(focus) => setFieldFocus(focus && selectedId ? { blockId: selectedId, ...focus } : null)} onChange={(props) => editProps(selectedId!, props, true)} onDisplay={(value) => updateDisplay(selectedId!, value, true)} coach={onCoach && selectedId ? <VeraBlockCoach key={selectedId} title={config.components[selected.type]?.label ?? selected.type} values={coachValues(selected.props)} fresh={selectedId === createdId} ask={({ trigger, values }) => onCoach({ trigger, blockType: selected.type, values })} /> : undefined} {...(FQ_EDITOR ? { live: editorBlockMeta(config, selected.type).live, visibility: sectionVisibility(page.doc, selectedId!), onVisibility: (target: Device, visible: boolean) => setVisible(selectedId!, target, visible), onBase: (patch: Pick<SectionDisplay, 'tone' | 'width' | 'anchor'>) => updateSection(selectedId!, (doc) => patchSectionBase(doc, selectedId!, patch), `Styled ${blockName(selectedId)}`) } : {})} />  : <div className="we-empty"><span className="we-orb lg" aria-hidden /><strong>Nothing selected</strong><span>Click any section on the page, or pick one in Layers. Double-click text to edit it, and press / to add a section.</span></div>)}</>}
    {(panel === 'header' || panel === 'footer') && <WebsiteChromeInspector area={panel} chrome={draft.chrome} defaults={chromeDefaults} sourceSettingsHref={`${origin}/spaces/${links.slug}/settings`} onChange={(chrome) => commit({ ...draft, chrome }, { label: panel === 'header' ? 'Edited header' : 'Edited footer' })} onTheme={() => { setTab('Theme'); setLeft(true) }} onPages={() => { setTab('Pages'); setLeft(true) }} onMenu={() => setModal('menu')} />}
    {panel === 'page' && <><label className={k('we-field')}>Page name<Input variant="seamless" key={`${page.slug}:${page.label}`} defaultValue={page.label} maxLength={80} onKeyDown={(event) => { if (event.key === 'Enter') event.currentTarget.blur(); if (event.key === 'Escape') { event.currentTarget.value = page.label; event.currentTarget.blur() } }} onBlur={(event) => { if (event.target.value.trim()) commit({ ...draft, pages: draft.pages.map((item) => item.slug === page.slug ? { ...item, label: event.target.value } : item) }, { label: 'Renamed page' }) }} /></label><p className={k('we-note')}>Changing the name updates navigation. The page address stays the same.</p>
      {/* A THEME PER PAGE (LIVE-699): the shared site style's per-page override, live at once like the theme. */}
      <div className={k('we-field')}>{FQ_EDITOR ? <span className="l">Page theme</span> : 'Page theme'}<div className={k('we-choice-row')} role="group" aria-label="Page theme">{[{ id: null as SiteThemeId | null, label: 'Same as site' }, ...SITE_THEMES.map((t) => ({ id: t.id as SiteThemeId | null, label: t.label }))].map((o) => <button type="button" key={o.id ?? 'site'} className={pressedChoice(pageTheme === o.id)} aria-pressed={pageTheme === o.id} onClick={() => { if (pageTheme === o.id) return; const pages = { ...style.pages }; if (o.id) pages[page.slug] = o.id; else delete pages[page.slug]; void saveStyle({ pages: { [page.slug]: o.id } }, { ...style, pages }) }}>{o.label}</button>)}</div></div>
      <p className={k('we-note')}>This page can wear the other theme. Same as site follows the Theme tab, and the change shows on your live website at once.</p>{styleError && <p role="alert" className={k('we-note')}>{styleError}</p>}<div className={k('we-actions')}><button type="button" className={k('we-action secondary')} disabled={draft.pages.indexOf(page) <= 1 || page.slug === 'home'} onClick={() => movePage(-1)}>Move earlier</button><button type="button" className={k('we-action secondary')} disabled={draft.pages.indexOf(page) >= draft.pages.length - 1 || page.slug === 'home'} onClick={() => movePage(1)}>Move later</button></div>{upgradableCount([page.doc]) > 0 && <button type="button" className={k('we-row')} onClick={() => setModal('layouts')}>Update to new layouts</button>}<button type="button" className={k('we-row')} onClick={() => { setPanel('seo'); setRight(true) }}>SEO and sharing</button>{page.slug !== 'home' && <button type="button" className={k('we-row')} onClick={() => setModal('delete-page')}><Trash2 size={15} />Remove page</button>}</>}
    {panel === 'seo' && (FQ_EDITOR ? <><div className="fld"><label htmlFor={`${uid}-title`}>Page title <em>{page.seo.title.length} / {SEO_TITLE_ADVISED}</em></label><Input id={`${uid}-title`} className="in" value={page.seo.title} placeholder={`${page.label} | ${brandName}`} maxLength={200} onChange={(e) => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, seo: { ...p.seo, title: e.target.value } } : p) }, { label: 'Search and sharing', burst: `seo-title:${page.slug}` })} /></div><div className="fld"><label htmlFor={`${uid}-description`}>Description <em>{page.seo.description.length} / {SEO_DESCRIPTION_ADVISED}</em></label><Textarea id={`${uid}-description`} className="in" value={page.seo.description} maxLength={500} onChange={(e) => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, seo: { ...p.seo, description: e.target.value } } : p) }, { label: 'Search and sharing', burst: `seo-description:${page.slug}` })} /></div>{(page.seo.title.length > SEO_TITLE_ADVISED || page.seo.description.length > SEO_DESCRIPTION_ADVISED) && <p className="note">Search results cut titles past {SEO_TITLE_ADVISED} characters and descriptions past {SEO_DESCRIPTION_ADVISED}.</p>}<div className="cap">Share preview</div><div className="share"><small>{host}</small><strong>{page.seo.title || `${page.label} | ${brandName}`}</strong><p>{page.seo.description}</p></div><div className="note">Search and sharing changes go live when you publish.</div></> : <><label className={k('we-field')}>Page title<Input variant="seamless" value={page.seo.title} placeholder={`${page.label} | ${brandName}`} maxLength={200} onChange={(e) => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, seo: { ...p.seo, title: e.target.value } } : p) }, { label: 'Search and sharing', burst: `seo-title:${page.slug}` })} /></label><label className={k('we-field')}>Description<Textarea variant="seamless" value={page.seo.description} maxLength={500} onChange={(e) => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, seo: { ...p.seo, description: e.target.value } } : p) }, { label: 'Search and sharing', burst: `seo-description:${page.slug}` })} /></label><div className={k('we-caption')}>Share preview</div><div className={k('we-share-card')}><small>{host}</small><strong>{page.seo.title || `${page.label} | ${brandName}`}</strong><p>{page.seo.description}</p></div><div className={k('we-note')}>Search and sharing changes go live when you publish.</div></>)}
    {panel === 'content' && <SlotsPanel groups={slotPanelModel(readSlots(metadata?.space), [page.doc], links.slug)} origin={origin} />}
    {panel === 'comments' && <><div className={k('we-note')}>{selectedId ? pinPosition?.blockId === selectedId ? 'Comment pinned at the selected position.' : 'Shift-click the page to choose a precise pin position.' : 'Select a section to pin a comment.'}</div>{page.comments.filter((c) => !c.resolved).map((c) => <article className={k('we-comment')} key={c.id}><button type="button" className={k('we-row')} onClick={() => setSelectedId(c.blockId)}><strong>{c.author}</strong></button><small>{formatStamp(c.createdAt)}</small><p>{c.text}</p>{c.replies?.map((reply) => <div className={k('we-comment-reply')} key={reply.id}><strong>{reply.author}</strong><small>{formatStamp(reply.createdAt)}</small><p>{reply.body}</p></div>)}{(c.replies?.length ?? 0) < 100 && <><label className={k('we-field')}>Reply to {c.author}<Textarea variant="seamless" aria-label={`Reply to comment by ${c.author}`} value={replies[c.id] ?? ''} maxLength={2000} onChange={(event) => setReplies((previous) => ({ ...previous, [c.id]: event.target.value }))} /></label><button type="button" className={k('we-action secondary')} disabled={!replies[c.id]?.trim()} onClick={() => replyToComment(c.id)}>Post reply</button></>}<button type="button" className={k('we-row')} onClick={() => commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, comments: p.comments.map((x) => x.id === c.id ? { ...x, resolved: true } : x) } : p) })}>Resolve</button></article>)}
      <label className={k('we-field')}>Comment<Textarea variant="seamless" value={comment} maxLength={2000} onChange={(e) => setComment(e.target.value)} /></label><button type="button" className={k('we-action')} disabled={!comment.trim() || !selectedId} onClick={addComment}>Post comment</button></>}
  </>
  const modalLabel = modal === 'publish' ? 'Publish website' : modal === 'templates' ? 'New page' : modal === 'delete-page' ? 'Remove page' : modal === 'menu' ? 'Menu and logo' : modal === 'theme' ? 'Change theme' : modal === 'layouts' ? 'Update layouts' : 'Add section'
  const modalTitle = modal === 'publish' ? 'Publish your changes' : modal === 'templates' ? 'Start a new page' : modal === 'delete-page' ? 'Remove this page?' : modal === 'menu' ? 'Menu and logo' : modal === 'theme' ? 'Change theme' : modal === 'layouts' ? 'Update to new layouts' : 'Add a section'
  const publishAction = () => { if (publishWhen === 'now') void save(true); else if (!scheduledAt || !Number.isFinite(new Date(scheduledAt).getTime()) || new Date(scheduledAt).getTime() <= Date.now()) setError('Choose a future date and time.'); else void save(false, new Date(scheduledAt).toISOString()) }
  const publishDisabled = !dirty || status === 'saving' || status === 'conflict'
  const publishLabel = status === 'saving' ? 'Saving…' : publishWhen === 'schedule' ? 'Schedule publish' : 'Publish now'
  const changeCount = changedPages.length + removedPages.length + (navigationChanged ? 1 : 0) + (chromeChanged ? 1 : 0) + (brandChanged ? 1 : 0) + (draft.theme !== persisted.published?.theme ? 1 : 0) + (lookChanged ? 1 : 0)
  const revisionReview = <RevisionReview draft={draft} persisted={persisted} links={links} host={host} onShow={(slug, id) => {
    setModal(null)
    pickPage(slug)
    if (id) select(id)
    else openChrome('header')
  }} />
  const versionsList = <>{persisted.versions.length ? persisted.versions.map((v) => <div className={k('we-version')} key={v.id}><div><strong>Published version {v.id}</strong><div className={k('we-note')}>{formatStamp(v.createdAt)}</div></div><button type="button" className={k('we-action secondary')} onClick={() => { commit(structuredClone(v.snapshot), { label: 'Restored a published version' }); setModal(null) }}>Restore to draft</button></div>) : <p className={k('we-note')}>Your first publish creates a version you can restore.</p>}</>
  const scheduledNotice = persisted.scheduled && <div><button type="button" className={k('we-action secondary')} disabled={status === 'saving'} onClick={() => void save(false, null)}>Cancel scheduled publish</button><p className={k('we-note')}>Scheduled for {formatStamp(persisted.scheduled.at)}. Later draft edits stay separate from that scheduled version.</p></div>
  const previewNote = !WEBSITE_THEMES_LIVE.has(draft.theme) && <p role="note" className={k('we-note')}>The {WEBSITE_THEME_LABEL[draft.theme]} theme is still in preview in the editor. Publishing saves this version, and your live website keeps its current look until this theme is ready.</p>
  const deletePageBody = <><p className={k('we-note')}>Remove {page.label} from this draft and its navigation? This takes effect on the live website when you publish. Undo restores the page.</p><button type="button" className={k('we-action')} onClick={() => { commit({ ...draft, pages: draft.pages.filter((item) => item.slug !== page.slug) }, { label: `Removed page ${page.label}` }); setModal(null); pickPage('home') }}>Remove page</button></>
  const logoPicker = <LoomPicker open={choosingLogo} onClose={() => setChoosingLogo(false)} kinds={['image', 'icon']} title="Choose website logo" onSelect={(url) => { commit({ ...draft, brand: { ...draft.brand, logo: url } }, { label: 'Logo' }); setChoosingLogo(false) }} />
  const veraContext = textSelection ? `Selected text · ${textSelection.field}${textSelection.path.length ? ' in card' : ''}` : selected ? config.components[selected.type]?.label ?? selected.type : page.label

  // ── FREQUENCY (design_handoff/frequency/templates/admin/Page Editor.html): the same editor in the design's
  // layout. Top bar, left rail (Pages, Layers, Add, Theme, Site), the stage with the Vera bar, the inspector
  // (Content, Design, Advanced, Notes) and the publish modal. Folding is the kit's data-lf / data-rf.
  if (FQ_EDITOR) {
    const veraVisible = asking || !!veraStatus || coachingQuestions.length > 0 || !!layoutLines
    // The design's save line: "Saving…", then "Draft saved · 2 min ago". A failed save says so and the line retries.
    const fqSaveLabel = status === 'saving' ? 'Saving…' : status === 'saved' ? (savedAt ? `Draft saved · ${savedAgo(savedAt, now)}` : 'Draft saved') : status === 'unsaved' ? 'Unsaved changes' : status === 'conflict' ? 'A newer draft exists' : 'Not saved · Retry'
    // "Section 2 of 8 · Live data" (the design's inspector header) for a top-level section; nested blocks keep the scope line.
    const sectionIndex = selectedId ? page.doc.content.findIndex((block) => block.props.id === selectedId) : -1
    const selectedMeta = selected ? editorBlockMeta(config, selected.type) : null
    const fqScope = panel === 'inspect' && sectionIndex >= 0 ? `Section ${sectionIndex + 1} of ${page.doc.content.length}${selectedMeta?.live ? ' · Live data' : ''} · ${inspectorScope}` : inspectorScope
    const nothingSelected = panel === 'inspect' && !selected
    // The Publish badge counts the change log; a draft that arrived with unpublished work counts its pages.
    const pendingCount = dirty ? changes.length || changeCount : 0
    const otherChanged = changedPages.filter((p) => p.slug !== page.slug).map((p) => p.label)
    // SCAN-970 (owner 2026-10-16: "When a user exits the admin editor it should go back to the website, not
    // the space"): the back control opens the live website at the page being edited.
    const backHref = websitePageUrl(host, persisted.published?.pages.some((p) => p.slug === page.slug) ? page.slug : 'home')
    const backLabel = 'Back to website'
    const suggestions = VERA_SUGGESTIONS[selectedMeta?.kind ?? '_']
    return <div data-editor-root data-kit="editor" className={fontClass} data-website-theme={draft.theme} style={{ ...websiteThemeVars(draft.theme, activeAccent), position: 'relative', zIndex: 60 }}>
      <style>{WEBSITE_TOKEN_CSS}</style>
      <div className="pe" data-lf={left ? '0' : '1'} data-rf={right ? '0' : '1'} data-preview={preview ? '1' : '0'}>
        <header className="top">
          <a className="ib" aria-label={backLabel} title={backLabel} href={backHref}><FqIcon name="back" /></a>
          <div className="brand"><span className="av" style={activeLogo ? { backgroundImage: `url(${JSON.stringify(activeLogo)})`, backgroundSize: 'contain', backgroundRepeat: 'no-repeat' } : { backgroundImage: 'none' }} aria-hidden /><span><b>{draft.chrome?.name || brandName}</b><small>{host}</small></span></div>
          <div className="pick" ref={pickRef}>
            <button type="button" aria-haspopup="menu" aria-expanded={pickOpen} onClick={() => setPickOpen(!pickOpen)}><span>{page.label}</span><FqIcon name="caret" /></button>
            <div className={`menu${on(pickOpen)}`} role="menu" aria-label="Pages">
              {draft.pages.map((p) => <button type="button" role="menuitem" key={p.slug} onClick={() => { pickPage(p.slug); setPickOpen(false); say(`Opened ${p.label}`) }}>{p.label}<span className="sp" /><span className={`dot ${pageState(p.slug)}`} aria-hidden /></button>)}
              <div className="sep" />
              <button type="button" role="menuitem" disabled={draft.pages.length >= 30} onClick={() => { setModal('templates'); setPickOpen(false) }}>+ New page</button>
            </div>
          </div>
          <button type="button" className={`save${status === 'saved' ? '' : ' dirty'}`} onClick={() => void save()} title="Save draft ⌘S" aria-label="Save draft" aria-describedby={`${uid}-save`}><i aria-hidden /><span id={`${uid}-save`} role="status">{fqSaveLabel}</span></button>
          <span className="sp" />
          {!!error && <button type="button" className="save-alert" role="alert" onClick={() => setRight(true)}>{error}</button>}
          {themeBar}
          <Icon label={left ? 'Fold left rail' : 'Open left rail'} aria-pressed={!left} onClick={() => (left ? setLeft(false) : openLeft())}><FqIcon name="fold-left" /></Icon>
          <div className="seg dev" role="group" aria-label="Device">{DEVICES.map(({ id, label }) => <button type="button" key={id} className={on(device === id).trim() || undefined} aria-label={label} title={label} aria-pressed={device === id} onClick={() => setDevice(id)}><FqIcon name={id} /></button>)}</div>
          <Icon label={right ? 'Fold inspector' : 'Open inspector'} aria-pressed={!right} onClick={() => (right ? setRight(false) : openRight())}><FqIcon name="fold-right" /></Icon>
          <Icon label="Undo" className="pe-wide" hint="Undo ⌘Z" aria-keyshortcuts="Meta+Z Control+Z" disabled={!historyCounts.past} onClick={() => travel(false)}><FqIcon name="undo" /></Icon>
          <Icon label="Redo" className="pe-wide" hint="Redo ⇧⌘Z" aria-keyshortcuts="Meta+Shift+Z Control+Shift+Z" disabled={!historyCounts.future} onClick={() => travel(true)}><FqIcon name="redo" /></Icon>
          <Icon label={preview ? 'Back to editor' : 'Preview'} hint={preview ? 'Back to editor · Esc' : 'Preview ⌘P'} aria-keyshortcuts="Meta+P Control+P" aria-pressed={preview} onClick={() => togglePreview()}><FqIcon name="eye" /></Icon>
          <span className="faces" role="img" aria-label={[`${author} · editing`, ...people.map((person) => `${person.name} · editing`)].join(', ')} title={[`${author} · editing`, ...people.map((person) => `${person.name} · editing`)].join(', ')}>{[{ key: 'me', name: author }, ...people.map((person) => ({ key: person.profileId, name: person.name }))].map((person) => <span key={person.key} aria-hidden>{person.name.split(' ').slice(0, 2).map((n) => n[0]).join('')}</span>)}</span>
          <button type="button" className="btn sm pe-wide" onClick={() => void share()}>Share</button>
          {publishedLive && <a className="btn sm" data-live-link href={liveSiteUrl} target="_blank" rel="noopener noreferrer" aria-label="View live site (opens in a new tab)">View live site</a>}
          <button type="button" className="btn pa" aria-label={pendingCount ? `Publish, ${pendingCount} ${pendingCount === 1 ? 'change' : 'changes'}` : 'Publish'} onClick={() => setModal('publish')}>Publish{pendingCount > 0 && <span className="pub-badge" aria-hidden>{pendingCount}</span>}</button>
        </header>
        <aside className="rail" aria-label="Website navigation">
          <div className="tabs" role="tablist" aria-label="Website tools">{TABS.map(({ label }) => <button type="button" role="tab" key={label} aria-selected={tab === label} className={on(tab === label).trim() || undefined} title={label} onClick={() => { setTab(label); openLeft(); if (label !== 'Add') setInsertAt(null) }}><FqIcon name={TAB_ICON[label]} /><span>{label}</span></button>)}</div>
          <div className="body" role="tabpanel" aria-label={tab} key={tab}>{railBody}</div>
          <div className="foot"><span className="lbl">Changes save as a draft</span><a className="btn sm txt" href={`https://${host}/`} target="_blank" rel="noreferrer">Live site</a></div>
        </aside>
        <main className="stage" data-device={device} aria-label="Website editor canvas" style={{ ['--pe-zoom' as string]: preview ? 1 : zoom / 100 }}>
          {ghostBanner}
          <div className="scroller"><WebsiteCanvas key={page.slug} pageSlug={page.slug} people={people} onCursor={(value) => { cursor.current = value }} doc={ghost?.doc ?? page.doc} theme={canvasTheme} danielTyackPreview={spaceSlug === 'danieltyack'} copperArmoryPreview={spaceSlug === 'consciouscopperarmory'} alloyPreview={persisted.published?.theme === 'Alloy'} kitDoc={kitDoc} onKitDisplay={updateKitDisplay} trySkin={trySheet} register={siteDials(pageLookStyle).register === 'day' ? 'day' : 'night'} dials={servicesDials(siteDials(pageLookStyle, themeEditor(pageLookStyle.theme).own))} device={device} config={config} metadata={metadata} live={live} nav={draft.pages} links={{ ...links, pages: draft.pages.map((p) => p.slug) }} origin={origin} title={page.label} brandName={brandName} logo={activeLogo} brandAccent={activeAccent} themeVars={canvasVars} spaceTheme={render.fonts} selectedId={selectedId} selectedEl={activeEl} revealEl={revealEl} onElementSelect={selectElement} onElements={reportElements} preview={preview || !!ghost} comments={page.comments} onSelect={select} onTextSelect={(selection) => { setTextSelection(selection); setFieldFocus(null) }} focusField={fieldFocus} onChromeSelect={openChrome} chrome={draft.chrome} onEdit={(id, field, value) => editProps(id, { [field]: value })} onAction={action} onCommentPin={(id, position) => { setSelectedId(id); setPinPosition({ blockId: id, ...position }); setPanel('comments'); openRight() }} onReorder={reorderSections} onInsert={insert} onDisplay={updateDisplay} onVisibility={(id, visible) => setVisible(id, device, visible)} look={siteLookOverrides(pageLookStyle)} fullFooter={siteLook(pageLookStyle).footer === 'full'} /></div>
          {!preview && <div className="zoom" role="group" aria-label="Zoom"><Icon label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom((z) => Math.max(50, z - 10))}><FqIcon name="minus" /></Icon><span aria-live="polite">{zoom}%</span><Icon label="Zoom in" disabled={zoom >= 100} onClick={() => setZoom((z) => Math.min(100, z + 10))}><FqIcon name="plus" /></Icon></div>}
          {!preview && veraHidden && <button type="button" className="vera-orb vera-tab" aria-label="Show Vera" aria-expanded={false} aria-keyshortcuts="Meta+K Control+K Meta+Backslash Control+Backslash" title="Show Vera (⌘K)" onClick={() => putVeraAway(false, true)}><span className="orb" aria-hidden /><span>Vera</span></button>}
          {!preview && !veraHidden && <section className={`vera${shotOver ? ' drop' : ''}`} aria-label="Vera" onDragOver={(e) => { if (onLayout && Array.from(e.dataTransfer.types).includes('Files')) { e.preventDefault(); setShotOver(true) } }} onDragLeave={() => setShotOver(false)} onDrop={(e) => { const file = veraImageFrom(e.dataTransfer); setShotOver(false); if (onLayout && file) { e.preventDefault(); void takeShot(file) } }}>
            <div className="vera-head"><span className="orb" aria-hidden /><b>Vera</b><span className="ctx">{veraContext}</span><button type="button" className="ib vera-hide" aria-label="Hide Vera" aria-expanded aria-keyshortcuts="Meta+Backslash Control+Backslash" title="Hide Vera (⌘\\)" onClick={() => putVeraAway(true)}><FqIcon name="close" /></button></div>
            <div className={`reply${on(veraVisible)}`} role="status">{asking ? 'Vera is thinking…' : <>{veraStatus && <p>{veraStatus}</p>}{coachingQuestions.map(question => <p key={question}>{question}</p>)}{coachingQuestions.length > 0 && <button type="button" className="btn sm txt" onClick={() => { setCoachingQuestions([]); setVeraStatus('') }}>Not now</button>}{layoutLines && layoutProposal && <VeraLayoutProposal note={layoutProposal.note} lines={layoutLines} refused={layoutProposal.refused} onToggle={toggleLayoutLine} onApply={applyLayout} onDismiss={() => setLayoutProposal(null)} previewing={!!ghost} onPreview={toggleGhost} buttonClass="btn sm ink" dismissClass="btn sm txt" />}</>}</div>
            <form className="bar" onSubmit={(e) => { e.preventDefault(); submitVera() }}>
              <Input ref={veraInput} aria-label="Ask Vera" aria-keyshortcuts="Meta+K Control+K" placeholder={onLayout ? 'Ask Vera a question, or to rearrange or restyle…' : 'Ask Vera to help review your writing…'} value={request} onChange={(e) => { setRequest(e.target.value); if (e.target.value === '/') { setRequest(''); insert(page.doc.content.length) } }} onPaste={(e) => { const file = veraImageFrom(e.clipboardData); if (onLayout && file) { e.preventDefault(); void takeShot(file) } }} />
              {onLayout && <label className="ib vera-attach" title="Add a screenshot"><FqIcon name="photo" /><span className="sr-only">Add a screenshot for Vera</span><input type="file" accept="image/png,image/jpeg,image/webp" className="sr-only" onChange={(e) => { void takeShot(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>}
              <button type="submit" className="btn sm ink" disabled={asking || shotPreparing}>Ask</button>
            </form>
            {shot && <div className="vera-shot"><img src={shot} alt="Your screenshot for Vera" /><span>Vera will look at this with your next ask.</span><button type="button" className="btn sm txt" onClick={() => { setShot(null); setVeraStatus('') }}>Remove</button></div>}
            {onLayout && !shot && <p className="vera-drop-hint">Drop or paste a screenshot to show Vera what you mean.</p>}
            <div className="chips">{suggestions.map((chip) => <button type="button" key={chip.label} disabled={asking || !selected} onClick={() => startCoaching(chip.prompt, chip.fields)}>{chip.label}</button>)}</div>
          </section>}
        </main>
        <aside className="insp" aria-label="Inspector">
          {right && nothingSelected && <>{!!error && <div className="note err" role="alert">{error}{status === 'error' && <button type="button" className="row" onClick={() => void save()}>Retry save</button>}{status === 'conflict' && <button type="button" className="row" onClick={() => window.location.reload()}>Reload newer draft</button>}</div>}
            <div className="empty"><span className="orb" aria-hidden /><b>Nothing selected</b>Click any section on the page, or pick one in Layers.</div></>}
          {right && !nothingSelected && <>
            <div className="ih"><span className="ic"><FqIcon name={panel === 'comments' ? 'message' : panel === 'seo' ? 'search' : panel === 'header' || panel === 'footer' ? 'layers' : panel === 'page' ? 'page' : selectedMeta?.icon ?? 'settings'} /></span><span className="grow"><b>{inspectorTitle}</b><small>{fqScope}</small></span><Icon label="Fold inspector" onClick={() => setRight(false)}><FqIcon name="fold-right" /></Icon></div>
            {(panel === 'inspect' || panel === 'comments') && <div className="isub"><div className="seg" role="tablist" aria-label="Inspector">{INSPECTOR_TABS.map((t) => <button type="button" role="tab" key={t.id} aria-selected={shownTab === t.id} className={on(shownTab === t.id).trim() || undefined} onClick={() => { if (t.id === 'notes') setPanel('comments'); else { setInspectorTab(t.id); setPanel('inspect') } }}>{t.label}{t.id === 'notes' && activeComments.length > 0 ? ` ${activeComments.length}` : ''}</button>)}</div></div>}
            <div className="fields">{inspectorBody}</div>
            {panel === 'inspect' && selected && selectedId && <div className="ifoot"><button type="button" className="btn sm" onClick={() => action(selectedId, 'copy')}><FqIcon name="copy" />Duplicate</button><button type="button" className="btn sm danger" onClick={() => action(selectedId, 'delete')}><FqIcon name="trash" />Delete</button></div>}
          </>}
        </aside>
      </div>
      {logoPicker}
      <div className={`toast${on(!!toast)}`} role="status" aria-live="polite">{toast}</div>
      {firstPick && !modal && <div className="ov on" onClick={closeFirstPick}><Dialog label="Pick your look" className="fp">
        <Icon label="Close" className="x" onClick={closeFirstPick}><FqIcon name="close" /></Icon>
        {firstPickSheet}
      </Dialog></div>}
      {modal && <div className="ov on" onClick={() => setModal(null)}><Dialog label={modalLabel}>
        <Icon label="Close dialog" className="x" onClick={() => setModal(null)}><FqIcon name="close" /></Icon>
        {modal === 'publish' && <span className="eyebrow">{draft.chrome?.name || brandName} · {page.label}</span>}
        <h2>{modal === 'publish' ? 'Ready to publish?' : modalTitle}</h2>
        {modal === 'menu' && <SiteMenuEditor slug={links.slug} />}
        {modal === 'theme' && <ThemeChanger themes={SITE_THEMES} current={draft.theme} pages={pageDocs} labels={WEBSITE_THEME_LABEL} editorTheme={(id) => EDITOR_THEME[id]} onPick={pickTheme} onTry={(id) => { setTryId(id); setModal(null) }} onApplyKit={applyKitChoice} onPreviewKit={previewKitChoice} suggestedNiche={metadata?.niche as KitNiche | null | undefined} />}
        {modal === 'layouts' && <UpdateLayouts doc={page.doc} pageLabel={page.label} onClose={() => setModal(null)} onApply={(next) => { commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, doc: next } : p) }, { label: 'Updated to new layouts' }); setModal(null) }} />}
        {modal === 'insert' && <div className="modal-body">{palette}</div>}
        {modal === 'delete-page' && deletePageBody}
        {modal === 'templates' && <><label className="fld"><span className="l">Page name</span><Input className="in" autoFocus value={pageName} maxLength={80} onChange={(e) => setPageName(e.target.value)} /></label>{error && <p role="alert" className="note err">{error}</p>}<div className="blocks">{WEBSITE_PAGE_TEMPLATES.map(({ name, description }) => <button type="button" key={name} className="blk" disabled={!pageName.trim()} onClick={() => newPage(name)}><span className="th" aria-hidden><i className="a s" /><i className="w" /><i /></span>{name}<small>{description}</small></button>)}</div></>}
        {modal === 'publish' && <>{previewNote}{draftList.length > 1 && <p className="note">Going live: {draftList.find((d) => d.id === activeDraftId)?.label}. Your other theme drafts stay here.</p>}
          <div className="chg">{!dirty ? <div>No changes since last publish</div> : changes.length ? changes.map((label) => <div key={label}><FqIcon name="edit" /><b>{label}</b></div>) : <>{changedPages.map((p) => <div key={p.slug}><FqIcon name="page" /><b>{p.label}</b><span className="sp" />Updated</div>)}{removedPages.map((item) => <div key={item.slug}><FqIcon name="trash" /><b>{item.label}</b><span className="sp" />Removed</div>)}{navigationChanged && <div><FqIcon name="layers" /><b>Navigation</b><span className="sp" />Updated</div>}{chromeChanged && <div><FqIcon name="settings" /><b>Header and footer</b><span className="sp" />Updated</div>}{brandChanged && <div><FqIcon name="palette" /><b>Brand settings</b><span className="sp" />Updated</div>}{draft.theme !== persisted.published?.theme && <div><FqIcon name="palette" /><b>Theme</b><span className="sp" />{WEBSITE_THEME_LABEL[draft.theme]}</div>}</>}</div>
          {revisionReview}
          {publishChecks(draft.pages, config, { otherChanged }).map((check) => <div className="chk" key={check.text}><i className={check.ok ? undefined : 'w'} aria-hidden>{check.ok ? '✓' : '!'}</i>{check.text}</div>)}
          <div className="seg when" role="group" aria-label="When"><button type="button" className={on(publishWhen === 'now').trim() || undefined} aria-pressed={publishWhen === 'now'} onClick={() => setPublishWhen('now')}>Publish now</button><button type="button" className={on(publishWhen === 'schedule').trim() || undefined} aria-pressed={publishWhen === 'schedule'} onClick={() => setPublishWhen('schedule')}>Schedule</button></div>
          {publishWhen === 'schedule' && <label className="fld"><span className="l">Publish date and time <em>Your local time zone</em></span><Input className="in" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} /></label>}
          {scheduledNotice}
          <div className="acts end"><button type="button" className="btn" onClick={() => setModal(null)}>Keep editing</button><button type="button" className="btn pa" disabled={publishDisabled} onClick={publishAction}>{publishWhen === 'schedule' && status !== 'saving' ? 'Schedule' : publishLabel}</button></div>{error && <p className="note err" role="alert">{error}</p>}
          <details className="drw"><summary>Published versions</summary>{versionsList}</details></>}
      </Dialog></div>}
    </div>
  }

  const sectionCount = page.doc.content.length
  const selectedIndex = selected ? page.doc.content.findIndex((b) => b.props.id === selected.props.id) : -1
  const pendingCount = changedPages.length + removedPages.length + (navigationChanged || chromeChanged || brandChanged || draft.theme !== persisted.published?.theme ? 1 : 0)
  const saveText = status === 'saving' ? 'Saving…' : status === 'saved' ? (dirty ? 'Draft saved · not published yet' : 'Draft saved · published') : status === 'unsaved' ? 'Unsaved changes' : 'Draft needs attention'
  // THE SITE EDITOR (design_handoff_site_editor, the Frequency design system): the chrome wears the system's own
  // Commons tokens and faces whatever theme the site wears; only the canvas frame wears the site's theme.
  return <div data-editor-root className={`we-shell ${fontClass ?? ''}`} data-left-folded={!left} data-right-folded={!right} data-preview={preview} onKeyDown={keys}>
    {trying && <TryItOnBar label={SITE_THEME_DEFS.find((t) => t.id === trying)?.label ?? 'this theme'} legacyCount={legacyBlocksOn(pageDocs, trying).count} onKeep={() => { const t = SITE_THEMES.find((x) => x.id === trying); setTryId(null); if (t) pickTheme(t) }} onLeave={() => setTryId(null)} />}
    <link rel="stylesheet" href={DS_FACES} precedence="default" />
    <header className="we-top">
      <a className="we-icon" aria-label="Back to website" title="Back to website" href={websitePageUrl(host, persisted.published?.pages.some((p) => p.slug === page.slug) ? page.slug : 'home')}><ChevronLeft size={18} aria-hidden /></a>
      <div className="we-brand">{activeLogo ? <img className="we-logo" src={activeLogo} alt="" /> : <span className="we-logo" aria-hidden />}<div><strong>{draft.chrome?.name || brandName}</strong><small>{host}</small></div></div>
      <div className="we-pick">
        <button type="button" className="we-page-pick" aria-haspopup="menu" aria-expanded={pageMenu} onClick={() => setPageMenu(!pageMenu)}><span>{page.label}</span><ChevronDown size={16} aria-hidden /></button>
        {pageMenu && <div className="we-menu" role="menu" onKeyDown={(e) => { if (e.key === 'Escape') setPageMenu(false) }}>{draft.pages.map((p) => { const live = persisted.published?.pages.some((b) => b.slug === p.slug); const changed = changedPages.includes(p); return <button type="button" role="menuitem" key={p.slug} aria-current={p.slug === page.slug} onClick={() => { pickPage(p.slug); setPageMenu(false) }}>{p.label}<span className="we-spacer" />{(changed || !live) && <i className="we-dot" data-tone={live ? 'draft' : 'new'} aria-label={live ? 'Unpublished changes' : 'Not published yet'} />}</button> })}<div className="we-sep" /><button type="button" role="menuitem" disabled={draft.pages.length >= 30} onClick={() => { setPageMenu(false); setModal('templates') }}>+ New page</button></div>}
      </div>
      <button type="button" className="we-save" data-dirty={status !== 'saved' || undefined} onClick={() => void save()} title="Save draft" aria-label="Save draft" role="status"><i aria-hidden /><span>{saveText}</span></button>
      <span className="we-spacer" />
      {!!error && <button type="button" className="we-save-alert" role="alert" onClick={() => setRight(true)}>{error}</button>}
      <Icon label={left ? 'Fold left rail' : 'Open left rail'} className="we-history" onClick={() => setLeft(!left)}><PanelLeft size={18} aria-hidden /></Icon>
      <div className="we-device" role="group" aria-label="Device">{DEVICES.map(({ id, icon: DeviceIcon, label }) => <button type="button" key={id} aria-label={label} title={label} aria-pressed={device === id} onClick={() => setDevice(id)}><DeviceIcon size={17} aria-hidden /></button>)}</div>
      <Icon label={right ? 'Fold inspector' : 'Open inspector'} className="we-history" onClick={() => setRight(!right)}><PanelRight size={18} aria-hidden /></Icon>
      <Icon label="Undo" className="we-history" disabled={!historyCounts.past} onClick={() => travel(false)}><Undo2 size={18} aria-hidden /></Icon>
      <Icon label="Redo" className="we-history" disabled={!historyCounts.future} onClick={() => travel(true)}><Redo2 size={18} aria-hidden /></Icon>
      <details className="we-mobile-history"><summary aria-label="Editor tools">Tools</summary><div>{DEVICES.map(({ id, label }) => <button key={id} type="button" className="we-row" aria-pressed={device === id} onClick={() => setDevice(id)}>{label} width</button>)}<button type="button" className="we-row" disabled={!historyCounts.past} onClick={() => travel(false)}>Undo</button><button type="button" className="we-row" disabled={!historyCounts.future} onClick={() => travel(true)}>Redo</button><button type="button" className="we-row" onClick={() => void save()}>Save draft</button></div></details>
      <Icon label="Preview" aria-pressed={preview} onClick={() => setPreview(!preview)}><Eye size={18} aria-hidden /></Icon>
      <div className="we-presence" title={`${author} · editing`}><span className="we-avatar">{author.split(' ').slice(0, 2).map((n) => n[0]).join('')}</span>{people.map((person) => <span key={person.profileId} className="we-avatar" title={`${person.name} · editing`}>{person.name.split(' ').slice(0, 2).map((n) => n[0]).join('')}</span>)}</div>
      {publishedLive && <a className="we-action secondary" data-live-link href={liveSiteUrl} target="_blank" rel="noopener noreferrer" aria-label="View live site (opens in a new tab)"><span>View live site</span></a>}
      <button type="button" className="we-action pa" onClick={() => setModal('publish')}><span>Publish</span>{pendingCount > 0 && <small>{pendingCount}</small>}</button>
    </header>
    <aside className={`we-rail we-left ${left ? '' : 'we-folded'}`} aria-label="Website navigation" style={preview ? { visibility: 'hidden' } : undefined}>
      {left ? <><div className="we-tabs" role="tablist" aria-label="Website tools">{TABS.map(({ label, icon: TabIcon }) => <button type="button" role="tab" key={label} aria-selected={tab === label} onClick={() => setTab(label)}><TabIcon size={18} aria-hidden /><span>{label}</span></button>)}</div>
        <div className="we-rail-scroll" role="tabpanel" aria-label={tab}>
          {railBody}
        </div></> : <div className="we-strip">{TABS.map(({ label, icon: TabIcon }) => <Icon key={label} label={label} onClick={() => { setTab(label); setLeft(true) }}><TabIcon size={18} /></Icon>)}</div>}
      <div className="we-foot"><span className="we-foot-lbl">Changes save as a draft</span><a className="we-action txt sm" aria-label="Website home" href={`https://${host}/`} target="_blank" rel="noreferrer">Live site</a></div>
    </aside>
    <main className="we-stage" data-device={device} aria-label="Website editor canvas">
      {themeBar}
      {ghostBanner}
      <div className="we-frame-scroller"><div className="we-frame-card"><WebsiteCanvas zoom={zoom} key={page.slug} pageSlug={page.slug} people={people} onCursor={(value) => { cursor.current = value }} doc={ghost?.doc ?? page.doc} theme={canvasTheme} danielTyackPreview={spaceSlug === 'danieltyack'} copperArmoryPreview={spaceSlug === 'consciouscopperarmory'} alloyPreview={persisted.published?.theme === 'Alloy'} kitDoc={kitDoc} onKitDisplay={updateKitDisplay} trySkin={trySheet} register={siteDials(pageLookStyle).register === 'day' ? 'day' : 'night'} dials={servicesDials(siteDials(pageLookStyle, themeEditor(pageLookStyle.theme).own))} device={device} config={config} metadata={metadata} live={live} nav={draft.pages} links={{ ...links, pages: draft.pages.map((p) => p.slug) }} origin={origin} title={page.label} brandName={brandName} logo={activeLogo} brandAccent={activeAccent} themeVars={canvasVars} spaceTheme={render.fonts} selectedId={selectedId} selectedEl={activeEl} revealEl={revealEl} onElementSelect={selectElement} onElements={reportElements} preview={preview || !!ghost} comments={page.comments} onSelect={select} onTextSelect={(selection) => { setTextSelection(selection); setFieldFocus(null) }} focusField={fieldFocus} onChromeSelect={openChrome} chrome={draft.chrome} onEdit={(id, field, value) => editProps(id, { [field]: value })} onAction={action} onCommentPin={(id, position) => { setSelectedId(id); setPinPosition({ blockId: id, ...position }); setPanel('comments'); openRight() }} onReorder={reorderSections} onInsert={insert} onDisplay={updateDisplay} look={siteLookOverrides(pageLookStyle)} fullFooter={siteLook(pageLookStyle).footer === 'full'} /></div></div>
      {!preview && <div className="we-zoom"><Icon label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom((z) => Math.max(50, z - 10))}><Minus size={15} aria-hidden /></Icon><span>{zoom}%</span><Icon label="Zoom in" disabled={zoom >= 100} onClick={() => setZoom((z) => Math.min(100, z + 10))}><Plus size={15} aria-hidden /></Icon></div>}
      {!preview && <VeraDock>
        {(asking || veraStatus || coachingQuestions.length > 0 || !!layoutLines) && <div className="we-thread">
          <p role="status"><b>Vera</b>{selected ? ` · ${config.components[selected.type]?.label ?? selected.type}` : ''}<br />{asking ? 'Vera is thinking…' : veraStatus}</p>{coachingQuestions.length > 0 && <div className="we-proposal"><div className="we-caption">Questions for your writing</div>{coachingQuestions.map(question => <p key={question}>{question}</p>)}<button type="button" className="we-action txt sm" onClick={() => { setCoachingQuestions([]); setVeraStatus('') }}>Not now</button></div>}{layoutLines && layoutProposal && <VeraLayoutProposal className="we-proposal" note={layoutProposal.note} lines={layoutLines} refused={layoutProposal.refused} onToggle={toggleLayoutLine} onApply={applyLayout} onDismiss={() => setLayoutProposal(null)} previewing={!!ghost} onPreview={toggleGhost} buttonClass="we-action ink sm" dismissClass="we-action txt sm" />}</div>}
        <div className="we-suggestions"><button type="button" onClick={() => startCoaching('Help me decide which details to keep in this passage.')}>Review length</button><button type="button" onClick={() => startCoaching('What should I consider about welcoming tone while writing in my own words?')}>Review tone</button><button type="button" onClick={() => startCoaching('Which questions should I consider while writing my own heading for this section?')}>Review the heading</button><button type="button" onClick={() => insert(page.doc.content.length)}>Add a section</button></div>
        <form className="we-vera-bar" onSubmit={(e) => { e.preventDefault(); submitVera() }}>
          <span className="we-orb" aria-hidden />
          <Input variant="seamless" aria-label="Ask Vera" placeholder={onLayout ? 'Ask Vera a question, or to rearrange or restyle…' : 'Ask Vera to help review your writing…'} value={request} onChange={(e) => { setRequest(e.target.value); if (e.target.value === '/') { setRequest(''); insert(page.doc.content.length) } }} />
          <span className="we-context" title={textSelection ? `Selected text · ${textSelection.field}` : undefined}>{textSelection ? 'Selected text' : selected ? config.components[selected.type]?.label ?? selected.type : page.label}</span>
          <button type="submit" className="we-action ink sm" disabled={asking || shotPreparing}>Ask</button>
        </form>
      </VeraDock>}
    </main>
    <aside className={`we-rail we-right ${right ? '' : 'we-folded'}`} aria-label="Inspector" style={preview ? { visibility: 'hidden' } : undefined}>
      {right ? <><div className="we-inspector-head"><span className="we-ih-ic"><SectionIcon type={selected?.type ?? ''} size={18} /></span><span className="we-spacer"><b>{panel === 'seo' ? 'SEO and sharing' : panel === 'header' ? 'Header' : panel === 'footer' ? 'Footer' : panel === 'page' ? 'Page settings' : selected ? config.components[selected.type]?.label ?? selected.type : panel === 'comments' ? 'Notes' : 'Page'}</b><small>{panel === 'header' || panel === 'footer' ? 'Every page · all devices' : panel === 'seo' || panel === 'page' ? 'This page' : selected && selectedIndex >= 0 ? `Section ${selectedIndex + 1} of ${sectionCount}${/^(Space|Live)/.test(selected.type) || /Events|Circles|Tiers/.test(selected.type) ? ' · Live data' : ''}${device !== 'desktop' ? ` · ${device === 'phone' ? 'Phone' : 'Tablet'} only` : ''}` : `${sectionCount} sections`}</small></span><Icon label="Fold inspector" onClick={() => setRight(false)}><PanelRight size={18} aria-hidden /></Icon></div>
        {selected && (panel === 'inspect' || panel === 'comments') && <div className="we-isub"><div className="we-seg" role="tablist" aria-label="Section settings">{([['content', 'Content'], ['design', 'Design'], ['advanced', 'Advanced']] as const).map(([id, label]) => <button type="button" role="tab" key={id} aria-selected={panel === 'inspect' && inspTab === id} onClick={() => { setPanel('inspect'); setInspTab(id) }}>{label}</button>)}<button type="button" role="tab" aria-selected={panel === 'comments'} onClick={() => setPanel('comments')}>Notes{activeComments.filter((c) => c.blockId === selectedId).length > 0 && <small>{activeComments.filter((c) => c.blockId === selectedId).length}</small>}</button></div></div>}
        <div className="we-rail-scroll">
          {inspectorBody}
        </div></> : <div className="we-strip"><Icon label="Open inspector" onClick={() => { setPanel('inspect'); setRight(true) }}><Settings2 size={18} /></Icon><Icon label="Open comments" onClick={() => { setPanel('comments'); setRight(true) }}><MessageSquare size={18} /></Icon><Icon label="SEO and sharing" onClick={() => { setPanel('seo'); setRight(true) }}><Search size={18} /></Icon></div>}
      {right && panel === 'inspect' && selected && <div className="we-ifoot"><button type="button" className="we-action secondary" onClick={() => action(selected.props.id!, 'copy')}><Copy size={16} aria-hidden />Duplicate</button><button type="button" className="we-action danger" onClick={() => action(selected.props.id!, 'delete')}><Trash2 size={16} aria-hidden />Delete</button></div>}
    </aside>
    {logoPicker}
    {modal && <div className="we-overlay" onClick={() => setModal(null)}><Dialog label={modalLabel}>
      <div className="we-modal-head"><h2>{modalTitle}</h2><Icon label="Close dialog" onClick={() => setModal(null)}><X size={18} /></Icon></div>
      {modal === 'menu' && <SiteMenuEditor slug={links.slug} />}
      {modal === 'theme' && <ThemeChanger themes={SITE_THEMES} current={draft.theme} pages={pageDocs} labels={WEBSITE_THEME_LABEL} editorTheme={(id) => EDITOR_THEME[id]} onPick={pickTheme} onTry={(id) => { setTryId(id); setModal(null) }} onApplyKit={applyKitChoice} onPreviewKit={previewKitChoice} suggestedNiche={metadata?.niche as KitNiche | null | undefined} />}
      {modal === 'layouts' && <UpdateLayouts doc={page.doc} pageLabel={page.label} onClose={() => setModal(null)} onApply={(next) => { commit({ ...draft, pages: draft.pages.map((p) => p.slug === page.slug ? { ...p, doc: next } : p) }, { label: 'Updated to new layouts' }); setModal(null) }} />}
      {modal === 'insert' && palette}
      {modal === 'delete-page' && deletePageBody}
      {modal === 'templates' && <><label className="we-field">Page name<Input variant="seamless" autoFocus value={pageName} maxLength={80} onChange={(e) => setPageName(e.target.value)} /></label>{error && <p role="alert" className="we-error">{error}</p>}<div className="we-template-grid">{WEBSITE_PAGE_TEMPLATES.map(({ name, description }) => <button type="button" key={name} className="we-template" disabled={!pageName.trim()} onClick={() => newPage(name)}><span className="we-template-mark"><span /><span /><span /></span><strong>{name}</strong><small>{description}</small><small>{draft.theme} layout</small></button>)}</div></>}
      {modal === 'publish' && <>{previewNote}{draftList.length > 1 && <p className="we-note">Going live: {draftList.find((d) => d.id === activeDraftId)?.label}. Your other theme drafts stay here.</p>}<div className="we-caption">Changes</div>{changedPages.length ? changedPages.map((p) => <div className="we-row" key={p.slug}><FileText size={15} />{p.label}<small>Updated</small></div>) : <p className="we-note">No page content changes.</p>}{removedPages.map((item) => <div className="we-row" key={item.slug}><Trash2 size={15} />{item.label}<small>Removed</small></div>)}{navigationChanged && <div className="we-row"><Layers size={15} />Navigation updated</div>}{chromeChanged && <div className="we-row"><Settings2 size={15} />Header and footer updated</div>}{brandChanged && <div className="we-row"><Palette size={15} />Brand settings updated</div>}{draft.theme !== persisted.published?.theme && <div className="we-row"><Palette size={15} />Theme: {draft.theme}</div>}
        {revisionReview}
        <div className="we-caption">When</div>
        <label className="we-row"><Input variant="seamless" type="radio" name="publish-when" checked={publishWhen === 'now'} onChange={() => setPublishWhen('now')} />Publish now</label>
        <label className="we-row"><Input variant="seamless" type="radio" name="publish-when" checked={publishWhen === 'schedule'} onChange={() => setPublishWhen('schedule')} />Schedule</label>
        {publishWhen === 'schedule' && <label className="we-field">Publish date and time<Input variant="seamless" type="datetime-local" value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} /><span>Uses your local time zone.</span></label>}
        {scheduledNotice}<div className="we-actions"><button type="button" className="we-action" disabled={publishDisabled} onClick={publishAction}>{publishLabel}<ArrowRight size={15} /></button><a className="we-action secondary" href={`https://${host}/`} target="_blank" rel="noreferrer">View website</a></div>{error && <p className="we-error" role="alert">{error}</p>}
        <div className="we-caption">Versions</div>{versionsList}</>}
    </Dialog></div>}
  </div>
}
