#!/usr/bin/env node
// EMAIL-215: the old Email Studio editor shell is gone. Every email door opens the Email app writer, so nothing drew
// the Email Studio workspace, its editor pane, the designer, the compose toolbar, the context bar or the preview.
// Checks: (1) those files are deleted, the email-design client no longer exports them, and nothing imports them;
// (2) the consequences their rows pinned still hold where the app does the job: a saved campaign loads behind
// render_path_email and the save path is tested (LIVE-1059, SCAN-627); the writer shows its save state and runs
// the checks (EMAIL-173); an opened draft draws its subject once per layout (EMAIL-184); the shared saved-sections
// table exists for the sends that still read it (EMAIL-042).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const GONE = ['workspace.tsx', 'editor-pane.tsx', 'designer/email-designer.tsx', 'designer/vera-panel.tsx', 'compose-toolbar.tsx', 'context-bar.tsx', 'preview.tsx']
for (const f of GONE) if (existsSync(`components/admin/email-studio/${f}`)) bad.push(`components/admin/email-studio/${f} still exists`)
const client = code(read('modules/email-design/client.ts'))
if (/EmailEditorPane|EmailStudioWorkspace|EmailPreview\b/.test(client)) bad.push('the email-design client still exports the old editor shell')
const walk = (d, out = []) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
const OLD = /from ['"][^'"]*email-studio\/(workspace|editor-pane|designer\/[a-z-]+|compose-toolbar|context-bar|preview)['"]/
for (const f of ['app', 'components', 'lib', 'modules'].flatMap((d) => walk(d))) if (OLD.test(code(read(f)))) bad.push(`${f} still imports the old editor shell`)

const actions = read('app/(main)/admin/email-studio/actions.ts')
if (!actions.includes("renderPathEnabled('email')")) bad.push('a campaign load is not behind render_path_email')
if (!existsSync('app/(main)/admin/email-studio/actions.test.ts')) bad.push('the campaign save path has no test')
const editor = read('components/frequency/email/editor.tsx')
if ((editor.match(/role="status">/g) ?? []).length < 2) bad.push('the writer does not show its save state on desktop and phone')
if (!/editorChecks/.test(read('components/frequency/email/use-email-editor.ts'))) bad.push('the writer does not run the checks')
if ((editor.match(/<h1 /g) ?? []).length !== 2) bad.push('an opened draft does not draw its subject once per layout')
if (!/create table public\.email_saved_sections/.test(read('supabase/migrations/20270346015100_email_saved_sections.sql'))) bad.push('the shared saved-sections table is missing')

if (bad.length) {
  console.error(`EMAIL-215 FAILED:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-215 ok: the old Email Studio editor shell is gone; the app writer does its job')
