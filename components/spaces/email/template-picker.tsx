'use client'

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { FileText, Save, Trash2, Pencil, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/field'
import { STARTER_EMAIL_TEMPLATES, parseTextTemplate, type ParsedTemplateFile } from '@/lib/spaces/email-starter-templates'
import {
  createSpaceEmailTemplate,
  updateSpaceEmailTemplate,
  deleteSpaceEmailTemplate,
} from '@/lib/spaces/email-templates-actions'
import { isError } from '@/lib/action-result'

// TEMPLATE PICKER (ADR-380). Lets the owner reuse a saved subject + body: pick a template to PREFILL
// the composer (onLoadTemplate(subject, body) sets the composer's state), save the current draft as a
// new named template, and delete a template. All writes go through canEditProfile-gated server actions.
//
// 2026-09-05 (scan2 L9-08): with a template selected, the save row becomes the EDIT row: the name is
// editable and Update template writes the composer's current subject + body back onto that template
// through updateSpaceEmailTemplate. One component, two modes, no delete + recreate to fix a typo.
//
// 2026-12-02 (LIVE-2684, Toni QA 33): templates are BROWSABLE. Starter templates and the Space's saved
// templates are clickable cards (a closed dropdown that only appeared once something was saved left a new
// owner nothing to look at), and an owner can upload a template file (.txt, .md or .html) into the composer
// and save it as their own.
//
// Copy passes CONTENT-VOICE: plain, concrete, no narrated feelings, no em/en dashes.

const UPLOAD_MAX_BYTES = 200_000

const ENTITIES: Record<string, string> = { lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

function codePoint(n: number, raw: string): string {
  return n > 0 && n <= 0x10ffff ? String.fromCodePoint(n) : raw
}

/** Decode the common character references in plain text. `&amp;` goes last so `&amp;lt;` stays `&lt;`. */
function decodeEntities(text: string): string {
  return text
    .replace(/&#(\d+);/g, (m, n: string) => codePoint(Number(n), m))
    .replace(/&#x([0-9a-f]+);/gi, (m, n: string) => codePoint(parseInt(n, 16), m))
    .replace(/&(lt|gt|quot|apos|nbsp);/g, (_, k: string) => ENTITIES[k])
    .replace(/&amp;/g, '&')
}

const BLOCK_TAGS = new Set(['p', 'div', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'li', 'tr', 'blockquote', 'table', 'ul', 'ol'])
const SKIPPED_TAGS = new Set(['script', 'style', 'head'])

/**
 * Walk HTML as TEXT and keep only what sits between tags: every `<...>` is dropped, script/style/head
 * contents with it, and closing block tags become paragraph breaks. Nothing is parsed into a document, and
 * the result only ever fills a plain-text composer.
 */
function htmlToText(html: string): string {
  const lower = html.toLowerCase()
  let out = ''
  let i = 0
  while (i < html.length) {
    const open = html.indexOf('<', i)
    if (open < 0) {
      out += html.slice(i)
      break
    }
    out += html.slice(i, open)
    const close = html.indexOf('>', open)
    if (close < 0) break
    const tag = lower.slice(open + 1, close).trim()
    const closing = tag.startsWith('/')
    const name = (closing ? tag.slice(1) : tag).trim().split(/[\s/]/)[0] ?? ''
    i = close + 1
    if (!closing && SKIPPED_TAGS.has(name)) {
      const end = lower.indexOf(`</${name}`, i)
      const endClose = end < 0 ? -1 : lower.indexOf('>', end)
      i = endClose < 0 ? html.length : endClose + 1
    } else if (name === 'br') {
      out += '\n'
    } else if (closing && BLOCK_TAGS.has(name)) {
      out += '\n\n'
    }
  }
  return out
}

/** Read an uploaded HTML email into a subject (its <title>) and plain paragraphs. */
function parseHtmlTemplate(html: string): ParsedTemplateFile {
  const lower = html.toLowerCase()
  const tOpen = lower.indexOf('<title')
  const tStart = tOpen < 0 ? -1 : lower.indexOf('>', tOpen) + 1
  const tEnd = tStart > 0 ? lower.indexOf('</title', tStart) : -1
  const title = tEnd > 0 ? decodeEntities(htmlToText(html.slice(tStart, tEnd))).trim() : ''
  const text = decodeEntities(htmlToText(html))
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n')
  const parsed = parseTextTemplate(text)
  return { subject: title.slice(0, 200) || parsed.subject, body: parsed.body }
}

const CARD =
  'flex w-full flex-col items-start gap-0.5 rounded-control border px-3 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:opacity-50'
const CARD_ON = 'border-primary bg-primary-bg/40'
const CARD_OFF = 'border-border bg-surface hover:border-primary/60'

export function TemplatePicker({
  spaceId,
  slug,
  templates,
  currentSubject,
  currentBody,
  onLoadTemplate,
  disabled = false,
}: {
  spaceId: string
  slug: string
  /** The saved templates for this Space (resolved server-side). */
  templates: { id: string; name: string; subject: string; body: string }[]
  /** The composer's current subject + body (saved as a new template). */
  currentSubject: string
  currentBody: string
  /** Prefill the composer with a chosen template's subject + body. */
  onLoadTemplate: (subject: string, body: string) => void
  disabled?: boolean
}) {
  const router = useRouter()
  const [selectedId, setSelectedId] = useState('')
  const [newName, setNewName] = useState('')
  const [pending, start] = useTransition()
  const [error, setError] = useState<string | null>(null)
  // Edit mode (scan2 L9-08): the selected template's name, editable in place.
  const [editName, setEditName] = useState('')
  // A starter or an uploaded file loaded into the composer (highlight only: neither is editable here).
  const [starterId, setStarterId] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  function handleStarter(id: string) {
    const t = STARTER_EMAIL_TEMPLATES.find((x) => x.id === id)
    if (!t) return
    setSelectedId('')
    setEditName('')
    setStarterId(id)
    setError(null)
    onLoadTemplate(t.subject, t.body)
  }

  async function handleUpload(file: File | undefined) {
    if (!file) return
    setError(null)
    if (file.size > UPLOAD_MAX_BYTES) {
      setError('That file is too big for an email template. Pick a text, Markdown or HTML file under 200 KB.')
      return
    }
    const name = file.name.toLowerCase()
    const isHtml = name.endsWith('.html') || name.endsWith('.htm') || file.type === 'text/html'
    const isText = isHtml || name.endsWith('.txt') || name.endsWith('.md') || file.type.startsWith('text/')
    if (!isText) {
      setError('Upload a text (.txt), Markdown (.md) or HTML (.html) file.')
      return
    }
    try {
      const raw = await file.text()
      const parsed = isHtml ? parseHtmlTemplate(raw) : parseTextTemplate(raw)
      if (!parsed.body) {
        setError('That file has no message in it.')
        return
      }
      setSelectedId('')
      setEditName('')
      setStarterId('')
      onLoadTemplate(parsed.subject || currentSubject, parsed.body)
      setNewName(file.name.replace(/\.[^.]+$/, '').slice(0, 80))
    } catch {
      setError('Could not read that file. Try again.')
    }
  }

  function handleLoad(id: string) {
    setSelectedId(id)
    setStarterId('')
    setError(null)
    const t = templates.find((x) => x.id === id)
    setEditName(t?.name ?? '')
    if (t) onLoadTemplate(t.subject, t.body)
  }

  function handleUpdate() {
    const name = editName.trim()
    if (!selectedId || !name || disabled || pending) return
    setError(null)
    start(async () => {
      const res = await updateSpaceEmailTemplate(spaceId, slug, selectedId, name, currentSubject, currentBody)
      if (isError(res)) {
        setError(res.error)
        return
      }
      router.refresh()
    })
  }

  function handleSave() {
    const name = newName.trim()
    if (!name || disabled || pending) return
    setError(null)
    start(async () => {
      const res = await createSpaceEmailTemplate(spaceId, slug, name, currentSubject, currentBody)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setNewName('')
      router.refresh()
    })
  }

  function handleDelete() {
    if (!selectedId || disabled || pending) return
    setError(null)
    start(async () => {
      const res = await deleteSpaceEmailTemplate(spaceId, slug, selectedId)
      if (isError(res)) {
        setError(res.error)
        return
      }
      setSelectedId('')
      setEditName('')
      router.refresh()
    })
  }

  const selected = selectedId ? templates.find((t) => t.id === selectedId) : null

  return (
    <div className="space-y-3 rounded-card border border-border bg-surface p-5 lift-1">
      <div>
        <p className="inline-flex items-center gap-1.5 text-body-sm font-semibold text-text">
          <FileText className="h-4 w-4 text-subtle" aria-hidden /> Templates
        </p>
        <p className="mt-0.5 text-meta text-muted">
          Start from a template, pick one you saved, or upload your own. It fills the message below for you to edit.
        </p>
      </div>

      <div data-template-starters>
        <p className="text-meta font-medium text-muted">Start from</p>
        <ul className="mt-1.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {STARTER_EMAIL_TEMPLATES.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => handleStarter(t.id)}
                disabled={disabled}
                aria-pressed={starterId === t.id}
                className={`${CARD} ${starterId === t.id ? CARD_ON : CARD_OFF}`}
              >
                <span className="text-body-sm font-semibold text-text">{t.name}</span>
                <span className="text-2xs text-muted">{t.when}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>

      <div data-template-saved>
        <p className="text-meta font-medium text-muted">Your templates</p>
        {templates.length === 0 ? (
          <p className="mt-1 text-2xs text-muted">
            Nothing saved yet. Write a message, or start from one above, then save it as a template below.
          </p>
        ) : (
          <ul className="mt-1.5 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {templates.map((t) => (
              <li key={t.id}>
                <button
                  type="button"
                  data-template-id={t.id}
                  onClick={() => handleLoad(t.id)}
                  disabled={disabled}
                  aria-pressed={selectedId === t.id}
                  className={`${CARD} ${selectedId === t.id ? CARD_ON : CARD_OFF}`}
                >
                  <span className="w-full truncate text-body-sm font-semibold text-text">{t.name}</span>
                  <span className="w-full truncate text-2xs text-muted">{t.subject || 'No subject yet'}</span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {selected && (
          <button
            type="button"
            onClick={handleDelete}
            disabled={disabled || pending}
            className="mt-2 inline-flex items-center gap-1.5 text-meta font-medium text-muted hover:text-danger disabled:opacity-50"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden /> Delete &ldquo;{selected.name}&rdquo;
          </button>
        )}
      </div>

      {!disabled && (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" variant="ghost" size="sm" onClick={() => fileRef.current?.click()}>
            <Upload className="h-3.5 w-3.5" aria-hidden /> Upload a template
          </Button>
          <span className="text-2xs text-muted">A .txt, .md or .html file. A first line &ldquo;Subject: ...&rdquo; becomes the subject.</span>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.md,.html,.htm,text/plain,text/markdown,text/html"
            className="hidden"
            aria-label="Upload a template file"
            onChange={(e) => {
              void handleUpload(e.target.files?.[0])
              e.target.value = ''
            }}
          />
        </div>
      )}

      {/* 2026-09-05 (scan2 L9-08): with a template selected, this row edits that template instead. */}
      {!disabled && selected && (
        <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <label className="flex flex-col gap-1">
            <span className="text-meta font-medium text-muted">Update this template with your draft</span>
            <Input
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              placeholder="Name this template"
              maxLength={80}
              className="max-w-xs"
              aria-label="Template name"
            />
          </label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleUpdate}
            disabled={!editName.trim() || pending}
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden /> Update template
          </Button>
        </div>
      )}

      {!disabled && !selected && (
        <div className="flex flex-wrap items-end gap-2 border-t border-border pt-3">
          <label className="flex flex-col gap-1">
            <span className="text-meta font-medium text-muted">Save this draft as a template</span>
            <Input
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Name this template"
              maxLength={80}
              className="max-w-xs"
            />
          </label>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={handleSave}
            disabled={!newName.trim() || pending}
          >
            <Save className="h-3.5 w-3.5" aria-hidden /> Save template
          </Button>
        </div>
      )}

      {error && (
        <p className="rounded-card bg-danger-bg px-3 py-2 text-body-sm font-medium text-danger" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
