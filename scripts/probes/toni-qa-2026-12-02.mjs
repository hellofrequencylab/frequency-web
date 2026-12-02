#!/usr/bin/env node
// Toni Pitruzzello's House of Fates QA items 32-35 (owner thread 2026-12-02). One probe per row:
// `node scripts/probes/toni-qa-2026-12-02.mjs <ID>`. Each reads the code a host runs through and exits
// 1 (FAIL) while the problem its row names still stands.
import { existsSync, readFileSync } from 'node:fs'

const root = new URL('../../', import.meta.url)
const has = (p) => existsSync(new URL(p, root))
const code = (p) =>
  (has(p) ? readFileSync(new URL(p, root), 'utf8') : '')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

const PROBES = {
  // QA 32: picking Active on a draft Circle showed "Minified React error #441" because the settings
  // action THREW its refusal (production redacts a thrown server-action message). Now the action
  // publishes the draft through publishCircle and returns any refusal, and the autosave shows it.
  'LIVE-2681': () => {
    const f = []
    const actions = code('app/(main)/circles/admin-actions.ts')
    const body = actions.slice(actions.indexOf('export async function updateCircleSettings'), actions.indexOf('function readableAccessError'))
    if (!body) f.push('updateCircleSettings is missing')
    if (/throw new Error/.test(body)) f.push('updateCircleSettings still throws a refusal the host cannot read')
    if (!/await publishCircleAction\(id\)/.test(body)) f.push('Active on a draft does not publish through publishCircle')
    const hook = code('components/admin/rail/use-rail-autosave.ts')
    if (!/refusalOf\(res\)/.test(hook)) f.push('the rail autosave shows "Saved" when an action returns { error }')
    return f
  },
  // QA 35: a recording of any real length uploads. A server-action body over 4.5 MB never reaches the
  // server on Vercel, so the file goes straight to storage through a signed upload URL, and no upload path
  // posts the recording file through a server action any more.
  'LIVE-2682': () => {
    const f = []
    const server = code('lib/page-editor/loom-field-actions.ts')
    if (!/createSignedUploadUrl\(/.test(server)) f.push('the server does not mint a signed upload URL')
    if (!/path\.startsWith\(prefix\)/.test(server)) f.push('finishing an upload does not check the Space prefix')
    if (!/uploadToSignedUrl\(/.test(code('lib/airwaves/upload-recording.ts'))) f.push('the browser does not upload straight to storage')
    const consoleUi = code('app/(main)/spaces/[slug]/settings/airwaves/airwaves-console.tsx')
    if (!/uploadRecordingFile\(/.test(consoleUi)) f.push('the Airwaves console still posts the file through a server action')
    if (/export async function uploadRecordingAction/.test(code('app/(main)/spaces/[slug]/settings/airwaves/actions.ts'))) f.push('the 4.5 MB-capped upload action still exists')
    return f
  },
  // QA 35 (owner: "get Airwaves in everyone's loom"): the Loom picker has a Recordings tab on by default,
  // where a recording uploads and its link copies, and a download product can use a recording as its file.
  'LIVE-2683': () => {
    const f = []
    if (!/key: 'tab\.airwaves'[^}]*defaultOn: true/.test(code('lib/elements/registry.ts'))) f.push('the Airwaves tab is off by default in the Loom')
    const picker = code('components/loom/loom-picker.tsx')
    if (!/<LoomRecordingsView\b/.test(picker)) f.push('the Loom picker has no Recordings view')
    if (!/airwaves: true/.test(picker) || !/airwaves: true/.test(code('lib/loom/picker-actions.ts'))) f.push('the picker fallbacks still hide the Airwaves tab')
    const view = code('components/loom/loom-recordings-view.tsx')
    if (!/uploadRecordingFile\(/.test(view)) f.push('the Recordings tab cannot upload a recording')
    if (!/navigator\.clipboard\.writeText\(rec\.url\)/.test(view)) f.push('a recording link cannot be copied from the Loom')
    const form = code('app/(main)/spaces/[slug]/settings/shop/item-form.tsx')
    if (!/kinds=\{\['audio', 'video'\]\}/.test(form) || !/onSelect=\{\(url\) => setDeliveryUrl\(url\)\}/.test(form)) f.push('a download product cannot use a recording from Airwaves')
    if (!/Message after purchase/.test(form)) f.push('the after-purchase message is not labelled as one')
    return f
  },
  // QA 33: New campaign's Templates are browsable. Starter templates and saved templates are clickable
  // cards (not a dropdown that only appears once something is saved), and a template file can be uploaded.
  'LIVE-2684': () => {
    const f = []
    const starters = code('lib/spaces/email-starter-templates.ts')
    if ((starters.match(/id: 'starter-/g) ?? []).length < 5) f.push('there are fewer than five starter templates to browse')
    const picker = code('components/spaces/email/template-picker.tsx')
    if (!/STARTER_EMAIL_TEMPLATES\.map\(/.test(picker)) f.push('the starter templates are not shown')
    if (!/data-template-id=\{t\.id\}/.test(picker)) f.push('saved templates are not clickable cards')
    if (/<Select\b/.test(picker)) f.push('saved templates still hide in a dropdown')
    if (!/type="file"/.test(picker) || !/parseHtmlTemplate\(raw\)/.test(picker)) f.push('a template file cannot be uploaded')
    return f
  },
}

const id = process.argv[2]
const probe = PROBES[id]
if (!probe) {
  console.error(`no probe for ${id ?? '(none)'}; known: ${Object.keys(PROBES).join(', ')}`)
  process.exit(2)
}
const fails = probe()
if (fails.length) {
  console.log(`FAIL ${id}\n- ${fails.join('\n- ')}`)
  process.exit(1)
}
console.log(`PASS ${id}`)
