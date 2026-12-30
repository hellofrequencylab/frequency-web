'use client'

import { useState, useTransition, useRef, useEffect, useCallback, useMemo, type ReactNode } from 'react'
import { createHandleSearch } from '@/lib/mentions/search-handles-client'
import { Dialog } from '@/components/ui/dialog'
import Image from 'next/image'
import dynamic from 'next/dynamic'
import { Megaphone, ImagePlus, X, PenLine, Bold, Italic, List, Link2, Maximize2, Minimize2, ChevronDown, ChevronUp, Camera, Plus, BarChart3, HelpCircle, type LucideIcon } from 'lucide-react'
import { IconButton } from '@/components/ui/icon-button'
import { Input, Textarea } from '@/components/ui/field'
import { createPost } from '@/app/(main)/feed/actions'
import { isError } from '@/lib/action-result'
import { createClient } from '@/lib/supabase/client'
import { getInitials } from '@/lib/utils'
import { avatarSrc, avatarFocusStyle } from '@/lib/images/avatar-focus'
import { prepareImageForUpload } from '@/lib/library/image-shrink'
import { EmojiPicker } from './emoji-picker'
import { ComposeLightbox } from './compose-lightbox'
import { safeUploadPreviewSrc } from '@/lib/safe-image-src'
import { Select } from '@/components/ui/select'
import { DISPATCH_SCOPE_LABEL, POLL_LIMITS, type DispatchScope } from '@/lib/feed/compose-kinds'
import { Button } from '@/components/ui/button'
import { useEditBeforeUpload } from '@/components/image-edit/use-edit-before-upload'
import { postPhotoObjectPath, postPhotoUrl } from '@/lib/feed/post-photo-path'

const MAX_IMAGE_BYTES = 5 * 1024 * 1024 // 5 MB (post-prep; raw camera shots are converted + downscaled first)

// The composer's two send modes. Same shape as the Capture box's feature row so the two
// selectors read as one control (see the render, "PATTERN:" note).
type PostKind = 'feed' | 'poll' | 'ask'

// LIVE-682: Post, Poll and Ask for every member; Dispatch for whoever may announce here.
const MODES: { key: PostKind | 'dispatch'; label: string; icon: LucideIcon; hint: string }[] = [
  { key: 'feed', label: 'Post', icon: PenLine, hint: 'A regular post' },
  { key: 'poll', label: 'Poll', icon: BarChart3, hint: 'Poll: ask a question with options to vote on' },
  { key: 'ask', label: 'Ask', icon: HelpCircle, hint: 'Ask: a question the replies answer' },
  { key: 'dispatch', label: 'Dispatch', icon: Megaphone, hint: 'Dispatch: send an announcement to your group' },
]

type HandleResult = { id: string; handle: string; display_name: string; avatar_url: string | null }

// The one-time card after a post (install the app, notifications: LIVE-703). Lazy, because this
// composer is reachable from the (main) shell and the card is needed only after a post lands, and
// then at most once per device.
const DeviceNudge = dynamic(() => import('@/components/push/device-nudge').then((m) => m.DeviceNudge), {
  ssr: false,
})

// A small, consistent toolbar button. One look for every embedded control so the
// formatting row reads as one designed cluster, not a pile of mismatched icons.
function Tool({
  onClick,
  label,
  active = false,
  disabled = false,
  children,
}: {
  onClick: () => void
  label: string
  active?: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <IconButton
      size="xs"
      variant={active ? 'soft' : 'plain'}
      label={label}
      onMouseDown={(e) => e.preventDefault()} // keep the caret in the textarea
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </IconButton>
  )
}

export function Composer({
  scopeId,
  visibility = 'group',
  placeholder = 'Share something with your group…',
  canAnnounce = false,
  kind = 'post',
  autoImage = false,
  submitLabel,
  topSlot,
  bottomSlot,
  forceAnnouncement,
  compactTools = true,
  onSubmit,
  onUploadImage,
  postKind = 'feed',
  dispatchScopes = [],
  initialBody = '',
  submitKinds = false,
  announce,
}: {
  scopeId: string
  visibility?: 'public' | 'region' | 'cluster' | 'group'
  placeholder?: string
  canAnnounce?: boolean
  /** Capture mode (ADR-156): a 'note' submits post_type='note' — a quiet journal entry. */
  kind?: 'post' | 'note'
  /** Open the image picker on mount (the Capture "Photo" mode). */
  autoImage?: boolean
  /** Override the send-button label (Capture box uses "Capture"). */
  submitLabel?: string
  /** Rendered inside the box at the top. */
  topSlot?: ReactNode
  /** Replaces the Post/Dispatch toggle in the bottom row (Capture's feature row). */
  bottomSlot?: ReactNode
  /** When `bottomSlot` is set, force announcement on/off (the Dispatch feature). */
  forceAnnouncement?: boolean
  /** Tuck the formatting cluster behind a small "Format" toggle below the
   *  divider (default everywhere — writing stays front and center). */
  compactTools?: boolean
  /** Override the write path (the Space Community feed reuses THIS box but posts through its own gated
   *  space actions instead of createPost). Given the composed `body` + any uploaded `imageUrl`; return
   *  `{ error }` to surface a failure and keep the draft. When omitted, the default createPost path runs. */
  onSubmit?: (data: {
    body: string
    imageUrl: string | null
    /** The kind the person picked: a plain post unless `submitKinds` lets them pick a Poll or an
     *  Ask, or `canAnnounce` lets them announce (LIVE-2095). */
    kind: PostKind | 'note' | 'announcement'
    /** The poll's options when `kind` is 'poll' (raw, trimmed by the writer); empty otherwise. */
    pollOptions: string[]
  }) => Promise<{ error?: string } | void>
  /** LIVE-2095: with a custom onSubmit, keep the Poll and Ask chips and hand the picked kind to
   *  onSubmit (the Community wall). Off, a custom onSubmit always sends a plain post. */
  submitKinds?: boolean
  /** LIVE-2095: rename the Dispatch chip for a surface where the team "announces" rather than
   *  dispatches (the Community wall). The chip still sets post_type 'announcement'. */
  announce?: { label: string; hint: string }
  /** Override image upload (e.g. the Space's follower-gated community-image action). Returns the public
   *  URL, or null on failure. When omitted, the default upload to the `posts` bucket runs. */
  onUploadImage?: (file: File) => Promise<string | null>
  /** LIVE-682: the kind this box sends. A 'poll' adds its options under the question; an 'ask'
   *  is a question the replies answer. Ignored for a note, a Dispatch or a custom onSubmit. */
  postKind?: PostKind
  /** LIVE-682: the Dispatch reach this author may pick (lib/feed/compose-kinds dispatchScopesFor).
   *  With two or more, a Dispatch shows a "Send to" picker; createPost re-checks the pick. */
  dispatchScopes?: DispatchScope[]
  /** Seed the editor (the Share kind drops a Practice or Journey link in). */
  initialBody?: string
}) {
  const [body, setBody] = useState(initialBody)
  const photoEdit = useEditBeforeUpload()
  const [pollOptions, setPollOptions] = useState<string[]>(['', ''])
  const [dispatchScope, setDispatchScope] = useState<DispatchScope | null>(dispatchScopes.includes('hub') ? 'hub' : (dispatchScopes[0] ?? null))
  // The kind picked on the default bottom row; a mount that passes its own row (Capture) sets it.
  const [pickedKind, setPickedKind] = useState<PostKind>(postKind)
  const sendKind: PostKind = onSubmit && !submitKinds ? 'feed' : pickedKind
  const isPoll = sendKind === 'poll' && kind !== 'note'
  // Capture remounts the composer per feature (key=mode), so the Dispatch feature's
  // `forceAnnouncement` seeds the initial state — no effect needed.
  const [isAnnouncement, setIsAnnouncement] = useState(!!forceAnnouncement)
  const [isPending, startTransition] = useTransition()
  const [expanded, setExpanded] = useState(false)
  const [toolsOpen, setToolsOpen] = useState(!compactTools)
  const [manualHeight, setManualHeight] = useState<number | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  // Image upload state. TWO inputs back one photo control: a camera input
  // (capture='environment', force-opens the rear camera on mobile) and a library
  // input. On a touch device the photo control offers a quick "Take photo / Upload"
  // choice so the camera reliably opens; a desktop pointer goes straight to library.
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [imagePreview, setImagePreview] = useState<string | null>(null)
  const [imageError, setImageError] = useState('')
  const [postError, setPostError] = useState('')
  const [posted, setPosted] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const cameraInputRef = useRef<HTMLInputElement>(null)
  const [photoSheetOpen, setPhotoSheetOpen] = useState(false)

  // Mention autocomplete state
  const [mentionQuery, setMentionQuery] = useState<string | null>(null)
  const [mentionStart, setMentionStart] = useState<number>(0)
  const [suggestions, setSuggestions] = useState<HandleResult[]>([])
  const searchHandles = useMemo(() => createHandleSearch<HandleResult>(), [])
  const [activeSuggestion, setActiveSuggestion] = useState(0)
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Grow to fit what's typed (capped), unless the user has dragged a fixed height.
  // The lightbox gets a much taller ceiling so it actually feels distraction-free.
  useEffect(() => {
    const ta = textareaRef.current
    if (!ta) return
    if (manualHeight != null) {
      ta.style.height = `${manualHeight}px`
      return
    }
    ta.style.height = 'auto'
    const max = expanded ? 600 : 220
    ta.style.height = `${Math.min(ta.scrollHeight, max)}px`
  }, [body, manualHeight, expanded])

  // One photo entry point. On a touch device, offer a quick choice (Take photo
  // opens the camera, Upload opens the library); on a desktop pointer there's no
  // camera, so go straight to the library picker.
  const openPhotoPicker = useCallback(() => {
    const coarse =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(pointer: coarse)').matches
    if (coarse) setPhotoSheetOpen(true)
    else fileInputRef.current?.click()
  }, [])

  // Capture "Photo" mode: pop the photo picker as soon as the composer mounts.
  // Deferred a tick so the open isn't a synchronous setState inside the effect.
  useEffect(() => {
    if (!autoImage) return
    const t = setTimeout(() => openPhotoPicker(), 0)
    return () => clearTimeout(t)
  }, [autoImage, openPhotoPicker])

  function handleImageSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    // Clear the input now so re-selecting the SAME photo still fires onChange (and so a stale
    // selection can't linger if this rejects below).
    e.target.value = ''
    if (!file) return
    // Edit and crop first if they like (LIVE-4871), then the same checks and prep as before.
    photoEdit.open(file, (f) => attachImage(f))
  }

  async function attachImage(file: File) {

    if (!file.type.startsWith('image/')) {
      setImageError('Only image files are allowed.')
      return
    }

    setImageError('')
    // Prep in the browser first (the shared seam): an iPhone HEIC is converted to JPEG (a raw HEIC
    // stores fine but renders broken in every browser but Safari — including this preview), then big
    // camera shots are downscaled so they fit the cap (and don't blow up memory). A HEIC this browser
    // cannot convert gets an inline message instead of a broken upload.
    const prepared = await prepareImageForUpload(file)
    if ('error' in prepared) {
      setImageError(prepared.error)
      return
    }
    const processed = prepared.file
    if (processed.size > MAX_IMAGE_BYTES) {
      setImageError(`That image is too large (${(processed.size / 1024 / 1024).toFixed(1)} MB). Try a smaller one.`)
      return
    }

    setImageFile(processed)
    setImagePreview((prev) => {
      if (prev) URL.revokeObjectURL(prev)
      return URL.createObjectURL(processed)
    })
  }

  function removeImage() {
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setImageFile(null)
    setImagePreview(null)
    setImageError('')
    if (fileInputRef.current) fileInputRef.current.value = ''
    if (cameraInputRef.current) cameraInputRef.current.value = ''
  }

  async function uploadImage(): Promise<string | null> {
    if (!imageFile) return null

    const supabase = createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) {
      setImageError('You must be signed in to upload images.')
      return null
    }

    // SEC-090: the same bounded builder the photo route accepts, so a long file name still serves.
    const path = postPhotoObjectPath(user.id, imageFile.name)

    const { error } = await supabase.storage
      .from('posts')
      .upload(path, imageFile, { contentType: imageFile.type })

    if (error) {
      setImageError(`Upload failed: ${error.message}`)
      return null
    }

    // SEC-083: the posts bucket is private; the post stores the gated app path, never a public URL.
    return postPhotoUrl(path)
  }

  function submit() {
    const trimmed = body.trim()
    if ((!trimmed && !imageFile) || isPending) return

    setPostError('')
    startTransition(async () => {
      let imageUrl: string | null = null
      if (imageFile) {
        imageUrl = onUploadImage ? await onUploadImage(imageFile) : await uploadImage()
        if (!imageUrl) {
          // The default uploadImage sets its own imageError; a custom uploader is silent, so name it.
          if (onUploadImage) setImageError('Could not upload that image. Try again.')
          return // upload failed, abort
        }
      }

      // The Space Community feed reuses this box but posts through its own gated actions (onSubmit); the
      // default feed path builds the createPost FormData. Both keep the draft intact on failure.
      if (onSubmit) {
        const res = await onSubmit({
          body: trimmed,
          imageUrl,
          kind: isAnnouncement ? 'announcement' : kind === 'note' ? 'note' : sendKind,
          pollOptions: !isAnnouncement && isPoll ? pollOptions : [],
        })
        if (res && 'error' in res && res.error) {
          setPostError(res.error)
          return
        }
      } else {
        const fd = new FormData()
        fd.set('body', trimmed)
        fd.set('scopeId', scopeId)
        fd.set('visibility', visibility)
        fd.set('post_type', isAnnouncement ? 'announcement' : kind === 'note' ? 'note' : sendKind)
        if (isAnnouncement && dispatchScope) fd.set('dispatch_scope', dispatchScope)
        if (!isAnnouncement && isPoll) for (const o of pollOptions) fd.append('poll_option', o)
        if (imageUrl) fd.set('imageUrl', imageUrl)

        // Keep the composed text (and image) if the write failed, so nothing is lost.
        const res = await createPost(fd)
        if (res && isError(res)) {
          setPostError(res.error)
          return
        }
      }

      setBody('')
      setPollOptions(['', ''])
      setIsAnnouncement(false)
      setManualHeight(null)
      setExpanded(false)
      removeImage()
      setSuggestions([])
      setMentionQuery(null)
      setPosted(true)
    })
  }

  const fetchSuggestions = useCallback((q: string) => {
    if (debounceRef.current) clearTimeout(debounceRef.current)
    debounceRef.current = setTimeout(async () => {
      if (!q) { setSuggestions([]); return }
      // null = a stale response for a query the member has typed past: leave the list alone.
      const hits = await searchHandles(q)
      if (!hits) return
      setSuggestions(hits)
      setActiveSuggestion(0)
    }, 150)
  }, [searchHandles])

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const val = e.target.value
    setBody(val)

    // Detect @mention. Find last @ before cursor that has no space after it
    const cursor = e.target.selectionStart ?? val.length
    const textBefore = val.slice(0, cursor)
    const match = textBefore.match(/@([a-zA-Z0-9_]*)$/)
    if (match) {
      setMentionStart(cursor - match[0].length)
      setMentionQuery(match[1])
      fetchSuggestions(match[1])
    } else {
      setMentionQuery(null)
      setSuggestions([])
    }
  }

  function insertMention(profile: HandleResult) {
    const textarea = textareaRef.current
    if (!textarea) return
    const before = body.slice(0, mentionStart)
    const after  = body.slice(textarea.selectionStart ?? body.length)
    const newBody = `${before}@${profile.handle} ${after}`
    setBody(newBody)
    setMentionQuery(null)
    setSuggestions([])
    // Restore focus + cursor after the inserted mention
    setTimeout(() => {
      textarea.focus()
      const pos = before.length + profile.handle.length + 2
      textarea.setSelectionRange(pos, pos)
    }, 0)
  }

  // ── Formatting helpers — light markdown the feed renderer understands. ──────
  function surround(prefix: string, suffix: string, placeholder: string) {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart ?? body.length
    const end = ta.selectionEnd ?? body.length
    const raw = body.slice(start, end) || placeholder
    // Keep any leading/trailing whitespace OUTSIDE the emphasis delimiters: CommonMark treats
    // "**text **" (a space before the closing **) as a literal, non-rendering delimiter, so bolding a
    // selection that includes a trailing space would show the asterisks instead of bolding. Move the
    // spaces out so the ** always hugs the text.
    const lead = raw.match(/^\s*/)?.[0] ?? ''
    const trail = raw.match(/\s*$/)?.[0] ?? ''
    const core = raw.slice(lead.length, raw.length - trail.length) || placeholder
    const next = body.slice(0, start) + lead + prefix + core + suffix + trail + body.slice(end)
    setBody(next)
    requestAnimationFrame(() => {
      ta.focus()
      const a = start + lead.length + prefix.length
      ta.setSelectionRange(a, a + core.length)
    })
  }

  function toggleList() {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart ?? 0
    const end = ta.selectionEnd ?? 0
    const lineStart = body.lastIndexOf('\n', start - 1) + 1
    const lineEndIdx = body.indexOf('\n', end)
    const lineEnd = lineEndIdx === -1 ? body.length : lineEndIdx
    const lines = body.slice(lineStart, lineEnd).split('\n')
    const allBulleted = lines.every((l) => l.trim() === '' || /^- /.test(l))
    const next = lines
      .map((l) => (l.trim() === '' ? l : allBulleted ? l.replace(/^- /, '') : `- ${l}`))
      .join('\n')
    setBody(body.slice(0, lineStart) + next + body.slice(lineEnd))
    requestAnimationFrame(() => {
      ta.focus()
      ta.setSelectionRange(lineStart, lineStart + next.length)
    })
  }

  function insertText(text: string) {
    const ta = textareaRef.current
    if (!ta) return
    const start = ta.selectionStart ?? body.length
    const end = ta.selectionEnd ?? body.length
    setBody(body.slice(0, start) + text + body.slice(end))
    requestAnimationFrame(() => {
      ta.focus()
      const pos = start + text.length
      ta.setSelectionRange(pos, pos)
    })
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (suggestions.length > 0) {
      if (e.key === 'ArrowDown') {
        e.preventDefault()
        setActiveSuggestion(i => Math.min(i + 1, suggestions.length - 1))
        return
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault()
        setActiveSuggestion(i => Math.max(i - 1, 0))
        return
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        insertMention(suggestions[activeSuggestion])
        return
      }
      if (e.key === 'Escape') {
        setSuggestions([])
        setMentionQuery(null)
        return
      }
    }
    // Quick bold / italic, like every editor people already know.
    if (e.metaKey || e.ctrlKey) {
      if (e.key === 'b') { e.preventDefault(); surround('**', '**', 'bold text'); return }
      if (e.key === 'i') { e.preventDefault(); surround('*', '*', 'italic text'); return }
      if (e.key === 'Enter') { submit(); return }
    }
  }

  // Drag the corner grip to set a fixed height; clearing it returns to auto-grow.
  function startResize(e: React.PointerEvent) {
    e.preventDefault()
    const ta = textareaRef.current
    if (!ta) return
    const startY = e.clientY
    const startH = ta.offsetHeight
    function onMove(ev: PointerEvent) {
      setManualHeight(Math.max(64, startH + (ev.clientY - startY)))
    }
    function onUp() {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  function toggleExpand() {
    setManualHeight(null)
    setExpanded((v) => !v)
  }

  // Close dropdown on outside click
  useEffect(() => {
    function handleOutside() { setSuggestions([]); setMentionQuery(null) }
    if (suggestions.length > 0) document.addEventListener('click', handleOutside)
    return () => document.removeEventListener('click', handleOutside)
  }, [suggestions.length])

  // The default bottom row's modes: Poll and Ask ride the createPost path, Dispatch needs the right.
  const rowModes =
    kind === 'note'
      ? []
      : MODES.filter((m) => (m.key === 'dispatch' ? canAnnounce : m.key === 'feed' || !onSubmit || submitKinds)).map((m) =>
          m.key === 'dispatch' && announce ? { ...m, label: announce.label, hint: announce.hint } : m,
        )

  const canPost =
    (!!body.trim() || !!imageFile) &&
    !isPending &&
    (!isPoll || isAnnouncement || pollOptions.filter((o) => o.trim()).length >= POLL_LIMITS.minOptions)

  // ── The editor body — rendered the same inline or inside the lightbox. ──────
  const editor = (
    <div
      data-tour-anchor="composer"
      className={`relative bg-surface transition-shadow dark:bg-surface-elevated/80 ${
        expanded
          ? 'rounded-card border border-border p-5 lift-3'
          : 'rounded-card border border-border/70 p-4 lift-1 dark:border-border/60'
      }`}
    >
      {expanded && (
        <div className="mb-3 flex items-center justify-between">
          <p className="text-body-sm font-semibold text-muted">Compose</p>
          <Tool onClick={toggleExpand} label="Exit full screen">
            <Minimize2 className="h-4 w-4" />
          </Tool>
        </div>
      )}

      {topSlot && <div className="-mx-4 mb-3 border-b border-border px-4 pb-3">{topSlot}</div>}

      {/* Text region — soft, roomy, and auto-growing. */}
      <div className="relative">
        <Textarea
          variant="seamless"
          ref={textareaRef}
          aria-label={isAnnouncement ? 'Your announcement' : isPoll ? 'Your poll question' : sendKind === 'ask' ? 'Your question' : 'Your post'}
          value={body}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          placeholder={
            isAnnouncement
              ? 'Share an announcement with your group…'
              : isPoll
                ? 'What do you want to ask?'
                : sendKind === 'ask'
                  ? 'Ask the community something. Replies are the answers.'
                  : placeholder
          }
          rows={expanded ? 6 : 3}
          disabled={isPending}
          // `focus-visible:shadow-none` stays: this box is the `data-tour-anchor="composer"`
          // surface whose ring is suppressed UNLAYERED in app/globals.css (one of the three
          // sanctioned opt-outs in docs/INTERACTION-STATES.md §2), because the card itself lifts
          // on focus-within and a second ring inside it doubled up.
          className={`w-full leading-relaxed text-text/90 focus-visible:shadow-none ${
            expanded ? 'min-h-[40vh] text-body' : 'min-h-24 text-body-sm'
          }`}
        />

        {/* Pull handle — drag to resize, only on the inline box. */}
        {!expanded && (
          <button
            type="button"
            onPointerDown={startResize}
            aria-label="Drag to resize"
            title="Drag to resize"
            // 🔴 TOUCH TARGET (WCAG 2.5.5, 24px): axe measured this handle at 19.1 × 19.1 on
            // /feed in both viewports — `p-1` + a `w-2.5` glyph at the app's 106.25% root. The
            // box is grown to 24px+ WITHOUT moving the glyph: `h-6 w-6` with `items-end
            // justify-end` keeps the icon pinned to the same bottom-right corner it already
            // occupied, and the extra hit area grows up and left into the composer. The element
            // is absolutely positioned, so nothing reflows and the handle looks identical.
            className="absolute -bottom-1 right-0 flex h-6 w-6 items-end justify-end cursor-ns-resize p-1 text-border-strong hover:text-muted"
          >
            <svg viewBox="0 0 10 10" className="h-2.5 w-2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round">
              <path d="M9 3 3 9M9 6.5 6.5 9" />
            </svg>
          </button>
        )}

        {/* @mention autocomplete dropdown */}
        {suggestions.length > 0 && mentionQuery !== null && (
          <div
            className="absolute left-0 top-full z-50 mt-1 w-64 rounded-card border border-border bg-surface py-1 lift-3"
            onMouseDown={e => e.preventDefault()}
          >
            {suggestions.map((p, i) => (
              <button
                key={p.id}
                type="button"
                onClick={() => insertMention(p)}
                className={`flex w-full items-center gap-2.5 px-3 py-2 text-left text-body-sm transition-colors ${
                  i === activeSuggestion ? 'bg-primary-bg' : 'hover:bg-surface-elevated'
                }`}
              >
                {p.avatar_url ? (
                  <Image src={avatarSrc(p.avatar_url)} alt={p.display_name} width={24} height={24} style={avatarFocusStyle(p.avatar_url)} className="h-6 w-6 shrink-0 rounded-pill object-cover" />
                ) : (
                  <div className="flex h-6 w-6 shrink-0 items-center justify-center rounded-pill bg-primary-bg text-3xs font-bold text-primary-strong">
                    {getInitials(p.display_name)}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-meta font-semibold text-text">{p.display_name}</p>
                  <p className="truncate text-2xs text-muted">@{p.handle}</p>
                </div>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* LIVE-682: a poll's options, under its question. */}
      {isPoll && !isAnnouncement && (
        <div role="group" aria-label="Poll options" className="mt-3 space-y-2">
          {pollOptions.map((o, i) => (
            <div key={i} className="flex items-center gap-2">
              <Input
                aria-label={`Option ${i + 1}`}
                value={o}
                maxLength={POLL_LIMITS.label}
                placeholder={`Option ${i + 1}`}
                disabled={isPending}
                onChange={(e) => setPollOptions((all) => all.map((x, j) => (j === i ? e.target.value : x)))}
                className="min-w-0 flex-1"
              />
              {pollOptions.length > POLL_LIMITS.minOptions && (
                <IconButton label={`Remove option ${i + 1}`} disabled={isPending} onClick={() => setPollOptions((all) => all.filter((_, j) => j !== i))}>
                  <X className="h-4 w-4" aria-hidden />
                </IconButton>
              )}
            </div>
          ))}
          {pollOptions.length < POLL_LIMITS.maxOptions && (
            <button
              type="button"
              disabled={isPending}
              onClick={() => setPollOptions((all) => [...all, ''])}
              className="inline-flex items-center gap-1 rounded-control px-1 py-0.5 text-meta font-medium text-muted transition-colors hover:text-text"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden /> Add an option
            </button>
          )}
        </div>
      )}

      {/* LIVE-682: how far a Dispatch goes, limited to the tiers this author leads. */}
      {isAnnouncement && dispatchScopes.length > 1 && dispatchScope && (
        <label className="mt-3 flex items-center gap-2 text-meta font-medium text-muted">
          Send to
          <Select
            value={dispatchScope}
            disabled={isPending}
            onChange={(e) => setDispatchScope(e.target.value as DispatchScope)}
            wrapperClassName="inline-block w-max max-w-full"
            className="text-meta"
          >
            {dispatchScopes.map((d) => (
              <option key={d} value={d}>
                {DISPATCH_SCOPE_LABEL[d]}
              </option>
            ))}
          </Select>
        </label>
      )}

      {/* Image preview */}
      {/* Branch on the GUARDED value, not the raw one. Branching on `imagePreview` rendered the
          bordered frame, the preview box and the Remove button around an <img> with no src
          whenever the guard rejected — a broken-image chrome that looks like a bug in the
          uploader rather than a refused URL. */}
      {safeUploadPreviewSrc(imagePreview) && (
        <div className="relative mt-3 inline-block">
          {/* Local object-URL preview of the file being uploaded — a transient
              blob: src that the Next image optimizer can't (and shouldn't) touch,
              so a plain <img> is correct here. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={safeUploadPreviewSrc(imagePreview) ?? undefined} alt="Upload preview" className="max-h-48 rounded-card border border-border object-cover" />
          <button
            type="button"
            onClick={removeImage}
            className="absolute right-1.5 top-1.5 rounded-pill bg-ink/60 p-1 text-on-ink transition-colors hover:bg-ink/80"
            aria-label="Remove image"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}
      {imageError && <p className="mt-1.5 text-meta text-danger">{imageError}</p>}

      {/* Hidden inputs — camera (Take photo, capture='environment' force-opens the
          rear camera on mobile) + library (Upload, any saved image). */}
      <input ref={cameraInputRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={handleImageSelect} />
      <input ref={fileInputRef} type="file" accept="image/*" className="hidden" onChange={handleImageSelect} />
      {photoEdit.dialog}

      {/* Quick photo choice (touch only): Take photo opens the camera, Upload the
          library. A bottom sheet on phones, a centered card on larger touch screens. */}
      {photoSheetOpen && (
        <Dialog
          open
          onClose={() => setPhotoSheetOpen(false)}
          ariaLabel="Add a photo"
          align="bottom"
          className="max-w-sm"
        >
          <div className="w-full space-y-1 rounded-t-card border border-border bg-surface p-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] lift-3 sm:rounded-card sm:pb-2">
            <button
              type="button"
              onClick={() => { setPhotoSheetOpen(false); cameraInputRef.current?.click() }}
              className="flex w-full items-center gap-3 rounded-control px-4 py-3 text-left text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated"
            >
              <Camera className="h-5 w-5 text-primary-strong" /> Take photo
            </button>
            <button
              type="button"
              onClick={() => { setPhotoSheetOpen(false); fileInputRef.current?.click() }}
              className="flex w-full items-center gap-3 rounded-control px-4 py-3 text-left text-body-sm font-semibold text-text transition-colors hover:bg-surface-elevated"
            >
              <ImagePlus className="h-5 w-5 text-primary-strong" /> Upload from library
            </button>
            <button
              type="button"
              onClick={() => setPhotoSheetOpen(false)}
              className="flex w-full items-center justify-center rounded-control px-4 py-2.5 text-body-sm font-medium text-muted transition-colors hover:bg-surface-elevated"
            >
              Cancel
            </button>
          </div>
        </Dialog>
      )}

      {/* Formatting + media — the writing tools, cleanly clustered. Folded by
          default; the Format toggle lives BELOW the divider (full screen always
          shows the tools). */}
      {(toolsOpen || expanded) && (
      <div className="mt-2 flex items-center gap-0.5">
        <Tool onClick={() => surround('**', '**', 'bold text')} label="Bold (⌘B)" disabled={isPending}>
          <Bold className="h-4 w-4" />
        </Tool>
        <Tool onClick={() => surround('*', '*', 'italic text')} label="Italic (⌘I)" disabled={isPending}>
          <Italic className="h-4 w-4" />
        </Tool>
        <Tool onClick={toggleList} label="Bulleted list" disabled={isPending}>
          <List className="h-4 w-4" />
        </Tool>
        <Tool onClick={() => surround('[', '](https://)', 'link text')} label="Link" disabled={isPending}>
          <Link2 className="h-4 w-4" />
        </Tool>

        <span className="mx-1 h-4 w-px bg-border" />

        <EmojiPicker onSelect={insertText} disabled={isPending} />
        <Tool onClick={openPhotoPicker} label="Add a photo" active={!!imageFile} disabled={isPending}>
          <ImagePlus className="h-4 w-4" />
        </Tool>

        {!expanded && (
          <Tool onClick={toggleExpand} label="Full screen">
            <Maximize2 className="h-4 w-4" />
          </Tool>
        )}

        {compactTools && !expanded && (
          <Tool onClick={() => setToolsOpen(false)} label="Hide formatting">
            <ChevronDown className="h-4 w-4" />
          </Tool>
        )}
      </div>
      )}

      {/* Folded: the Format handle rides the fold line itself — its own slim
          row where the tools unfold, so the feature selector below never gets
          squeezed. */}
      {compactTools && !toolsOpen && !expanded && (
        <div className="mt-1.5">
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => setToolsOpen(true)}
            aria-expanded={false}
            className="inline-flex items-center gap-1 rounded-control px-1 py-0.5 text-2xs font-medium text-muted transition-colors hover:text-text"
          >
            <ChevronUp className="h-3 w-3" /> Format
          </button>
        </div>
      )}

      {/* Settings + send. */}
      <div className="mt-3 flex items-center justify-between gap-2 border-t border-border pt-3">
        {bottomSlot != null ? (
          bottomSlot
        ) : rowModes.length > 1 ? (
          // PATTERN: the same DAWN composer row as the Capture box's feature selector
          // (dawn/ui_kits/app/feed.jsx:138-148) — one labelled chip for the active mode
          // (radius-pill + border-strong hairline), the other modes as bare 32px
          // radius-control icon buttons, and NO `bg-surface-elevated p-0.5` track. WHY the
          // same pattern rather than tabs: this is the same choice this box's richer sibling
          // offers, so the two must read as one control, and neither navigates anywhere.
          // `title` is kept on each so the "what is a Dispatch" hint survives.
          <div className="inline-flex items-center gap-1">
            {rowModes.map((m) => {
              const active = m.key === 'dispatch' ? isAnnouncement : !isAnnouncement && m.key === pickedKind
              const pick = () => {
                if (m.key === 'dispatch') {
                  setIsAnnouncement(true)
                } else {
                  setIsAnnouncement(false)
                  setPickedKind(m.key)
                }
              }
              return active ? (
                <button
                  key={m.key}
                  type="button"
                  onClick={pick}
                  aria-pressed
                  title={m.hint}
                  className={`inline-flex items-center gap-1.5 rounded-pill border border-border-strong px-3 py-1.5 text-meta font-bold ${
                    m.key === 'dispatch' ? 'text-warning' : 'text-text'
                  }`}
                >
                  <m.icon className="h-3.5 w-3.5" aria-hidden />
                  {m.label}
                </button>
              ) : (
                <IconButton
                  key={m.key}
                  label={m.label}
                  title={m.hint}
                  tone={m.key === 'dispatch' ? 'warning' : 'default'}
                  onClick={pick}
                  aria-pressed={false}
                >
                  <m.icon className="h-4 w-4" aria-hidden />
                </IconButton>
              )
            })}
          </div>
        ) : (
          <span />
        )}

        <div className="flex items-center gap-2.5">
          <span className="hidden text-2xs text-muted sm:inline">⌘ + Enter</span>
          <Button
            size="sm"
            onClick={submit}
            disabled={!canPost}
            className="shrink-0"
          >
            {isPending
              ? kind === 'note' ? 'Saving…' : 'Posting…'
              : submitLabel ?? (isAnnouncement ? 'Announce' : kind === 'note' ? 'Save note' : 'Post')}
          </Button>
        </div>
      </div>

      {postError && <p className="mt-2 text-meta text-danger">{postError}</p>}
    </div>
  )

  if (expanded) {
    return <ComposeLightbox onClose={toggleExpand}>{editor}</ComposeLightbox>
  }

  return (
    <div className="mb-4">
      {editor}
      {/* A post is one of the two moments the owner ruled earns the install ask (LIVE-703). */}
      {posted && <DeviceNudge context="post" className="mt-3" />}
    </div>
  )
}
