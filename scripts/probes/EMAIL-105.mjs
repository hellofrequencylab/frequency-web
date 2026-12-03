#!/usr/bin/env node
// EMAIL-105: the Space Email Studio page (/spaces/<slug>/marketing) sat inside a 768px Focus column, so the email
// list, the block rail and the preview squeezed into the middle of a wide screen: the 600px email card rendered
// near 300px (one word per line) and the test-send controls floated in a tall form. This probe passes while the
// page uses the full-width Focus frame, the list folds below a wide screen behind an "Emails" toggle, and the
// page's test-send actions sit in a sticky studio bar (popup composers keep the classic toolbar).
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8')
const page = read('app/(main)/spaces/[slug]/marketing/page.tsx')
const focus = read('components/templates/focus-template.tsx')
const workspace = read('components/admin/email-studio/workspace.tsx')
const pane = read('components/admin/email-studio/editor-pane.tsx')
const fails = []
if (!/width="full"/.test(page)) fails.push('the marketing page does not use the full-width Focus frame')
if (!/full: 'max-w-none'/.test(focus)) fails.push('FocusTemplate has no full width')
if (!/LIST_WIDE_QUERY/.test(workspace) || !/aria-controls="email-studio-list"/.test(workspace)) fails.push('the email list has no fold toggle')
if (/truncate text-body-sm font-semibold text-text">\s*\{card\.subject/.test(workspace)) fails.push('list titles still truncate to one line')
if (!/studioBar=\{/.test(workspace)) fails.push('the workspace does not hand the editor a studio bar')
if (!/md:sticky md:top-\[var\(--app-header-h\)\]/.test(pane) || !/<ComposeActions[^>]*emphasis/.test(pane)) fails.push('the test-send actions are not in a sticky studio bar')
if (!/style=\{\{ background: 'var\(--color-surface\)' \}\}/.test(pane)) fails.push('the sticky bar is see-through under a glass theme')
if (!/ad-main:has\(\[data-email-studio\]\) \{ max-width: none; \}/.test(read('app/themes/frequency/admin-pages.css'))) fails.push('the console still caps the Email Studio at 1360px')
if (!/studioBar \?/.test(pane) || !/<ComposeToolbar/.test(pane)) fails.push('popup composers lost the classic toolbar fallback')
if (fails.length) { console.error(`EMAIL-105 FAIL\n - ${fails.join('\n - ')}`); process.exit(1) }
console.log('EMAIL-105 ok: the Email Studio page runs full width with a folding list and a sticky test-send bar')
