'use client'

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { NodeLayoutProvider, type SaveNodeLayout } from '@/components/entity-blocks/node-layout-store'
import type { NodeLayout } from '@/lib/entity-blocks/node-tree'
import { EntityLayoutProvider, useProfileLayout } from '@/components/entity-blocks/profile-layout-context'
import { EntityPageBuilder, type BuilderRailData } from '@/components/entity-blocks/profile-page-builder'
import { resolveRows, type EntityLayout } from '@/lib/entity-blocks/layout'
import type { BuilderLayout } from '@/lib/entity-blocks/rows-ops'
import type { SaveLayout } from '@/components/entity-blocks/profile-layout-context'
import type { EmailColors } from '@/lib/email-studio/render'
import type { ActionResult } from '@/lib/action-result'
import { ComposeActions, ComposeFields, ComposeToolbar, useSubjectEmoji } from './compose-toolbar'
import { EmailContextBar } from './context-bar'
import { EmailPreview } from './preview'
import { EmailCanvasEditor, NodeEmailCanvasEditor } from './email-canvas-editor'
import { NodeSeeder, useLegacyEmailModel, useNodeEmailModel } from './email-canvas-model'
import { EmailDesignerView, type DesignerEnvelope } from './designer/email-designer'
import type { VeraSuggest } from './designer/vera-panel'
import { deleteSharedSection, listSavedSections, saveSharedSection } from '@/lib/email-studio/saved-sections-actions'
import type { SavedLibrary } from '@/lib/email-studio/saved-sections'
import { saveEmailCampaign, sendTestEmail, type LoadedEmailCampaign } from '@/app/(main)/admin/email-studio/actions'

/** The Email Studio keeps saved sections in the shared table (EMAIL-042), so the whole team and every device sees them.
 *  STAFF ONLY: its actions are the marketing team's gate. A Space editor must never be handed it (LIVE-2523): the
 *  list ran on mount, and for a Space owner who is not staff the old redirecting gate threw them off the page. */
export const SHARED_SAVED_LIBRARY: SavedLibrary = {
  list: () => listSavedSections(),
  save: (input, fallbackName) => saveSharedSection({ ...input, fallbackName }),
  remove: (id) => deleteSharedSection(id),
}


/** The persist action shape the pane injects into the store + compose fields (matches saveEmailCampaign). */
type SaveCampaign = (
  id: string,
  patch: {
    layout?: BuilderLayout | EntityLayout | NodeLayout
    subject?: string
    preheader?: string
    fromName?: string
    replyMode?: 'broadcast' | 'conversation'
    purpose?: 'marketing' | 'lifecycle'
  },
) => Promise<{ error?: string }>

// EMAIL EDITOR PANE. The right pane's editor for ONE selected email. It REUSES the entity-blocks arranger
// UNCHANGED: it mounts the shared EntityLayoutProvider with kind 'email' and an injected `save` that persists
// to the campaign's block_json (the store owns the debounce), then renders the same EntityPageBuilder the
// Space page uses. Email is single-column (maxColumnsForKind('email') === 1), so the builder renders its
// block-LIST shape. Above the blocks sit the subject + preheader fields and the merge-tag / test-send /
// preview controls; a live preview compiles the working doc in-browser.
//
// This whole subtree is KEYED by campaign id upstream (in the workspace), so switching emails remounts the
// provider: the old store flushes its pending save, the new one seeds fresh. No em dashes (voice canon).

/** Run BEFORE the browser paints AND before the builder's passive-effect seed, so the store is seeded with
 *  the full layout (rows + hidden + content + style) first. On the server it is a no-op (effects never run
 *  there), so it degrades to a plain effect and avoids the SSR warning. */
const useIsoLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

const SAVE_DEBOUNCE_MS = 600

/** The compose fields whose autosave result is tracked (what is on file vs. what is typed). */
type SavedFields = { subject: string; preheader: string; fromName: string; replyMode: 'broadcast' | 'conversation'; purpose: 'marketing' | 'lifecycle' }
type SavedFieldKey = keyof SavedFields
const FIELD_LABELS: Record<SavedFieldKey, string> = {
  subject: 'Subject',
  preheader: 'Preview line',
  fromName: 'From name',
  replyMode: 'Replies',
  purpose: 'Email type',
}
/** The on-file value as the toolbar names it: the reply mode by its button label, a blank field as such. */
function fieldDisplay(key: SavedFieldKey, value: string): string {
  if (key === 'replyMode') return value === 'conversation' ? 'Conversation' : 'Announcement'
  if (key === 'purpose') return value === 'marketing' ? 'Promotion' : 'Newsletter'
  return value.trim() ? value : '(blank)'
}

/** Seeds the shared store from the loaded layout the INSTANT the pane mounts (layout effect → wins the
 *  store's first-seed race), so authored content + style are present before the arranger paints. */
function LayoutSeeder({ layout }: { layout: EntityLayout }) {
  const store = useProfileLayout()
  useIsoLayoutEffect(() => {
    if (!store || store.seeded) return
    const rows = layout.rows ?? resolveRows(layout, 'email')
    store.seed(rows, layout.hidden ?? [], layout.content ?? {}, layout.style ?? {})
  }, [store, layout])
  return null
}

/** The live preview, reading the WORKING layout off the shared store so it repaints as the operator edits.
 *  Falls back to the seed layout until the store is seeded. */
function LivePreview({
  layout,
  subject,
  preheader,
  colors,
}: {
  layout: EntityLayout
  subject: string
  preheader: string
  colors?: EmailColors
}) {
  const store = useProfileLayout()
  const working: EntityLayout = store?.seeded
    ? { rows: store.rows, hidden: store.hidden, content: store.content, style: store.style }
    : layout
  return <EmailPreview layout={working} subject={subject} preheader={preheader} colors={colors} />
}

/** The Email Studio page's compose block: a sticky header bar (the page's lead + the test-send actions) above
 *  the compose fields laid out across the editor's width. */
function StudioCompose({
  campaignId,
  lead,
  sendTest,
  subject,
  onSubject,
  ...fields
}: {
  campaignId: string
  lead: ReactNode
  sendTest: (id: string, to?: string) => Promise<ActionResult<{ to: string }>>
} & Omit<Parameters<typeof ComposeFields>[0], 'subjectRef' | 'layout'>) {
  const { subjectRef, insertEmoji } = useSubjectEmoji(subject, onSubject)
  return (
    <>
      <div
        data-email-studio-bar=""
        className="z-20 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-card border border-border bg-surface px-3 py-2.5 lift-1 md:sticky md:top-[var(--app-header-h)]"
        // Opaque on purpose: a theme may paint bordered cards as see-through glass, and a sticky bar the email
        // scrolls under must hide what passes beneath it.
        style={{ background: 'var(--color-surface)' }}
      >
        <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">{lead}</div>
        <div className="min-w-0 space-y-1">
          <ComposeActions campaignId={campaignId} onEmoji={insertEmoji} sendTest={sendTest} emphasis />
        </div>
      </div>
      <div className="rounded-card border border-border bg-surface p-3">
        <ComposeFields subjectRef={subjectRef} subject={subject} onSubject={onSubject} layout="grid" {...fields} />
      </div>
    </>
  )
}

type DesignerProps = Omit<Parameters<typeof EmailDesignerView>[0], 'model'>
function LegacyDesigner(props: DesignerProps) {
  return <EmailDesignerView model={useLegacyEmailModel()} {...props} />
}
function NodeDesigner(props: DesignerProps) {
  return <EmailDesignerView model={useNodeEmailModel()} {...props} />
}

export function EmailEditorPane({
  campaign,
  onSubjectChange,
  arrangement = 'stacked',
  sidebar,
  saveCampaign = saveEmailCampaign,
  sendTest = sendTestEmail,
  colors,
  savedLibrary,
  studioBar,
  vera,
}: {
  campaign: LoadedEmailCampaign
  /** Bubble a subject edit up so the left rail card relabels live. */
  onSubjectChange?: (id: string, subject: string) => void
  /** The persist action (layout + subject/preheader). Defaults to the admin saveEmailCampaign; a per-Space
   *  editor injects its own space-scoped, brand-compiling save (saveSpaceEmailDraft). */
  saveCampaign?: SaveCampaign
  /** The test-send action, injected into the compose toolbar (defaults to the admin sendTestEmail). */
  sendTest?: (id: string, to?: string) => Promise<ActionResult<{ to: string }>>
  /** Brand palette for the canvas + live preview (spaceEmailColors for a Space). Defaults to DAWN. */
  colors?: EmailColors
  /** Where "Save section" keeps blocks. Omitted: the team's shared library ONLY on the admin save path (no
   *  saveCampaign injected); any scoped editor (a Space) keeps them in this browser instead, because the shared
   *  library is staff-gated (LIVE-2523). The admin Email Studio workspace passes SHARED_SAVED_LIBRARY itself. */
  savedLibrary?: SavedLibrary
  /** 'stacked' (default): toolbar on top, canvas below, preview toggled beside it. 'trio': a full-width
   *  three-region layout — settings/controls LEFT, the block canvas CENTER, the live preview RIGHT. 'canvas'
   *  (prototype, flag-gated): the on-canvas WYSIWYG editor — block list + core settings LEFT, a live clickable
   *  email canvas RIGHT. All three share the SAME provider / seed / save / compile / preview / test-send. */
  arrangement?: 'stacked' | 'trio' | 'canvas'
  /** Extra controls rendered UNDER the compose fields in the LEFT column of the trio layout (e.g. the send /
   *  schedule panel). Ignored in the stacked layout. */
  sidebar?: ReactNode
  /** The Email Studio PAGE (canvas arrangement only): when given, the test-send actions move into a sticky
   *  header bar led by this node (the list toggle + the email's name), and the compose fields lay out across
   *  the width. Omitted (every popup composer): the compose toolbar renders exactly as before. */
  studioBar?: ReactNode
  /** EMAIL-187 (D3): Vera's paragraph suggester for the redesigned designer's Vera tab. Omitted: no Vera tab. */
  vera?: VeraSuggest
}) {
  const { id } = campaign
  // The shared library THIS pane may use: the team's staff-gated one only on the admin save path by default;
  // undefined for a Space editor, whose saved sections then live in the browser (LIVE-2523).
  const sharedLibrary = savedLibrary ?? (saveCampaign === saveEmailCampaign ? SHARED_SAVED_LIBRARY : undefined)
  const [subject, setSubject] = useState(campaign.subject)
  const [preheader, setPreheader] = useState(campaign.preheader)
  const [fromName, setFromName] = useState(campaign.fromName ?? '')
  const [replyMode, setReplyMode] = useState<'broadcast' | 'conversation'>(campaign.replyMode ?? 'broadcast')
  const [purpose, setPurpose] = useState<'marketing' | 'lifecycle'>(campaign.purpose ?? 'lifecycle')
  const [previewOpen, setPreviewOpen] = useState(false)

  // 2026-09-05 (scan2 L5-11): the field autosaves used to discard the action's { error }, so a failed save
  // left the operator typing against text that never landed and sending the previous subject. Every field
  // save now reads its result: `lastSaved` is what is ON FILE (seeded from the loaded row, advanced only by a
  // save that landed), and `saveFailure` names the fields whose latest value did not land, so the toolbar can
  // show "Not saved" beside the on-file value and offer a retry that resends the CURRENT value of those fields.
  const [lastSaved, setLastSaved] = useState<SavedFields>({
    subject: campaign.subject,
    preheader: campaign.preheader,
    fromName: campaign.fromName ?? '',
    replyMode: campaign.replyMode ?? 'broadcast',
    purpose: campaign.purpose ?? 'lifecycle',
  })
  const [saveFailure, setSaveFailure] = useState<{ message: string; keys: SavedFieldKey[] } | null>(null)

  const persistFields = useCallback(
    async (patch: Partial<SavedFields>) => {
      const keys = Object.keys(patch) as SavedFieldKey[]
      const res = await saveCampaign(id, patch)
      if (res?.error) {
        const message = res.error
        setSaveFailure((prev) => ({ message, keys: Array.from(new Set([...(prev?.keys ?? []), ...keys])) }))
        return
      }
      setLastSaved((prev) => ({ ...prev, ...patch }))
      setSaveFailure((prev) => {
        if (!prev) return null
        const left = prev.keys.filter((k) => !keys.includes(k))
        return left.length ? { ...prev, keys: left } : null
      })
    },
    [id, saveCampaign],
  )
  const retryFieldSave = useCallback(() => {
    if (!saveFailure) return
    const current: SavedFields = { subject, preheader, fromName, replyMode, purpose }
    const patch: Partial<SavedFields> = {}
    for (const k of saveFailure.keys) Object.assign(patch, { [k]: current[k] })
    void persistFields(patch)
  }, [saveFailure, persistFields, subject, preheader, fromName, replyMode, purpose])
  const saveNote = useMemo(
    () =>
      saveFailure
        ? {
            message: saveFailure.message,
            onFile: saveFailure.keys.map((k) => ({ label: FIELD_LABELS[k], value: fieldDisplay(k, lastSaved[k]) })),
            onRetry: retryFieldSave,
          }
        : null,
    [saveFailure, lastSaved, retryFieldSave],
  )

  // The arranger's injected persist: the store hands the freshest BuilderLayout here (debounced), and this
  // re-sanitizes + writes block_json server-side.
  const save = useCallback<SaveLayout>(
    (payload: BuilderLayout) => saveCampaign(id, { layout: payload }),
    [id, saveCampaign],
  )

  // The node store's persist (the canvas arrangement on a node document): the whole node document, debounced
  // by the store. The server decides whether it may be stored (render_path_email).
  const saveNodes = useCallback<SaveNodeLayout>(
    (payload: NodeLayout) => saveCampaign(id, { layout: payload }),
    [id, saveCampaign],
  )

  // Debounced subject / preheader save (separate from the layout store's own debounce).
  const fieldTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const scheduleFieldSave = useCallback(
    (patch: { subject?: string; preheader?: string; fromName?: string }) => {
      if (fieldTimer.current) clearTimeout(fieldTimer.current)
      fieldTimer.current = setTimeout(() => {
        void persistFields(patch)
      }, SAVE_DEBOUNCE_MS)
    },
    [persistFields],
  )
  useEffect(() => () => {
    if (fieldTimer.current) clearTimeout(fieldTimer.current)
  }, [])

  const onSubject = useCallback(
    (value: string) => {
      setSubject(value)
      onSubjectChange?.(id, value)
      scheduleFieldSave({ subject: value })
    },
    [id, onSubjectChange, scheduleFieldSave],
  )
  const onPreheader = useCallback(
    (value: string) => {
      setPreheader(value)
      scheduleFieldSave({ preheader: value })
    },
    [scheduleFieldSave],
  )
  const onFromName = useCallback(
    (value: string) => {
      setFromName(value)
      scheduleFieldSave({ fromName: value })
    },
    [scheduleFieldSave],
  )
  // Reply mode is a discrete toggle, so it saves immediately (no keystroke debounce).
  const onReplyMode = useCallback(
    (value: 'broadcast' | 'conversation') => {
      setReplyMode(value)
      void persistFields({ replyMode: value })
    },
    [persistFields],
  )
  // Email type (a promotion or a member newsletter) is a discrete toggle too, so it saves at once.
  const onPurpose = useCallback(
    (value: 'marketing' | 'lifecycle') => {
      setPurpose(value)
      void persistFields({ purpose: value })
    },
    [persistFields],
  )

  // The pre-fetched seed for the builder (skips its own rail fetch): matches this campaign so the owner/kind
  // gate opens. Rows/hidden come straight off the loaded layout; the LayoutSeeder above carries content/style.
  const seed = useMemo<BuilderRailData>(
    () => ({
      matchId: id,
      rows: campaign.layout.rows ?? resolveRows(campaign.layout, 'email'),
      hidden: campaign.layout.hidden ?? [],
      customized: true,
    }),
    [id, campaign.layout],
  )
  const loadRailData = useCallback(async (): Promise<BuilderRailData | null> => seed, [seed])

  // TRIO (Beta Campaign tab): the compose fields and the send / schedule panel sit as TWO COLUMNS across the
  // top; below them the editor runs full width with the block settings (the "Your page" canvas) on the LEFT
  // and the live inbox preview EXPANDED to fill the rest on the RIGHT. Reuses the SAME provider, seed, save,
  // compile/preview, merge tags, and test-send as the stacked layout; only the frame changes. The preview is
  // always on, so the compose toolbar hides its preview toggle.
  // CANVAS (prototype, flag-gated): the on-canvas WYSIWYG model. Reuses the SAME provider, seed, save,
  // compile, and (via the shared store) the live preview / test-send paths as the other arrangements; only the
  // editing surface changes. The compose fields sit on top; the send / schedule panel (sidebar) sits below.
  // The canvas arrangement's compose block: the classic toolbar card, or (on the Email Studio page) the sticky
  // studio bar plus the fields laid across the width. Same fields, same saves, same test-send either way.
  const composeFields = {
    subject,
    preheader,
    fromName,
    onSubject,
    onPreheader,
    onFromName,
    replyMode,
    onReplyMode,
    purpose,
    onPurpose,
    saveNote,
  }
  const canvasCompose = studioBar ? (
    <StudioCompose campaignId={id} lead={studioBar} sendTest={sendTest} {...composeFields} />
  ) : (
    <ComposeToolbar
      campaignId={id}
      {...composeFields}
      previewOpen
      onTogglePreview={() => {}}
      showPreviewToggle={false}
      sendTest={sendTest}
    />
  )
  const nodeLayout = campaign.nodeLayout
  // EMAIL-174: the redesigned designer (screens D3, D4, D5) on every canvas door, behind EMAIL_DESIGNER_V3_ENABLED
  // (the loader sets `designer`). Same providers, seed and saves; only the frame changes.
  if (arrangement === 'canvas' && campaign.designer === 'v3') {
    const envelope: DesignerEnvelope = {
      ...composeFields,
      fromFixed: campaign.fromFixed,
      audience: campaign.context.audience,
      status: campaign.context.status,
    }
    const designer = { colors, library: sharedLibrary, campaignId: id, envelope, sendTest, lead: studioBar, review: sidebar, vera }
    return nodeLayout ? (
      <NodeLayoutProvider save={saveNodes}>
        <NodeSeeder layout={nodeLayout} />
        <NodeDesigner {...designer} />
      </NodeLayoutProvider>
    ) : (
      <EntityLayoutProvider kind="email" save={save}>
        <LayoutSeeder layout={campaign.layout} />
        <LegacyDesigner {...designer} />
      </EntityLayoutProvider>
    )
  }
  if (arrangement === 'canvas' && nodeLayout) {
    // A node document (render_path_email on): the canvas runs on its own node store, so a block type can repeat.
    return (
      <NodeLayoutProvider save={saveNodes}>
        <NodeSeeder layout={nodeLayout} />
        <div className="space-y-4">
          <EmailContextBar context={campaign.context} />
          {canvasCompose}
          <NodeEmailCanvasEditor colors={colors} library={sharedLibrary} />
          {sidebar}
        </div>
      </NodeLayoutProvider>
    )
  }

  if (arrangement === 'canvas') {
    return (
      <EntityLayoutProvider kind="email" save={save}>
        <LayoutSeeder layout={campaign.layout} />
        <div className="space-y-4">
          {/* Ask #7: the context bar names the campaign/sequence, step, timing, audience, and status ABOVE the
              canvas, in every arrangement. Reads the server-resolved EmailEditorContext; never touches the
              canvas editor's rail-alignment or click-to-select. */}
          <EmailContextBar context={campaign.context} />
          {canvasCompose}
          <EmailCanvasEditor colors={colors} library={sharedLibrary} />
          {sidebar}
        </div>
      </EntityLayoutProvider>
    )
  }

  if (arrangement === 'trio') {
    return (
      <EntityLayoutProvider kind="email" save={save}>
        <LayoutSeeder layout={campaign.layout} />
        <div className="space-y-4">
          {/* Ask #7: the context bar names the campaign/sequence, step, timing, audience, and status ABOVE the
              canvas, in every arrangement. Reads the server-resolved EmailEditorContext; never touches the
              canvas editor's rail-alignment or click-to-select. */}
          <EmailContextBar context={campaign.context} />
          {/* TOP — the subject + preheader compose fields, FULL WIDTH above Your page and preview. */}
          <ComposeToolbar
            campaignId={id}
            subject={subject}
            preheader={preheader}
            fromName={fromName}
            onSubject={onSubject}
            onPreheader={onPreheader}
            onFromName={onFromName}
            replyMode={replyMode}
            onReplyMode={onReplyMode}
            purpose={purpose}
            onPurpose={onPurpose}
            saveNote={saveNote}
            previewOpen
            onTogglePreview={() => {}}
            showPreviewToggle={false}
            sendTest={sendTest}
          />
          {/* MIDDLE — the editor: a narrow Your page rail (~30%, min 220px) on the LEFT, the live preview
              taking the rest on the RIGHT. The preview auto-scales the fixed-width email to fit, so the whole
              email always shows with no scroll however wide this column ends up. */}
          <div className="grid gap-4 lg:grid-cols-[minmax(220px,30%)_minmax(0,1fr)]">
            <div className="min-w-0">
              <EntityPageBuilder pageId={id} kind="email" loadRailData={loadRailData} seed={seed} />
            </div>
            <div className="min-w-0">
              <LivePreview layout={campaign.layout} subject={subject} preheader={preheader} colors={colors} />
            </div>
          </div>
          {/* BOTTOM — the send / schedule panel, FULL WIDTH with all its controls in a row. */}
          {sidebar}
        </div>
      </EntityLayoutProvider>
    )
  }

  return (
    <EntityLayoutProvider kind="email" save={save}>
      <LayoutSeeder layout={campaign.layout} />
      <div className="space-y-4">
        <ComposeToolbar
          campaignId={id}
          subject={subject}
          preheader={preheader}
          fromName={fromName}
          onSubject={onSubject}
          onPreheader={onPreheader}
          onFromName={onFromName}
          replyMode={replyMode}
          onReplyMode={onReplyMode}
          purpose={purpose}
          onPurpose={onPurpose}
          saveNote={saveNote}
          previewOpen={previewOpen}
          onTogglePreview={() => setPreviewOpen((v) => !v)}
          sendTest={sendTest}
        />

        <div className={previewOpen ? 'grid gap-4 lg:grid-cols-2' : ''}>
          <div className="min-w-0">
            <EntityPageBuilder pageId={id} kind="email" loadRailData={loadRailData} seed={seed} />
          </div>
          {previewOpen && (
            <div className="min-w-0">
              <LivePreview layout={campaign.layout} subject={subject} preheader={preheader} colors={colors} />
            </div>
          )}
        </div>
      </div>
    </EntityLayoutProvider>
  )
}
