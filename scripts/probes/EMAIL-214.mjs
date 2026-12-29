#!/usr/bin/env node
// EMAIL-214: the old nurture step designer is gone. EMAIL-203 put Frequency's subscriber series in the Email app;
// this retires the admin page's editor so the series are written in one place. Checks: (1) the old manager and step
// designer files are deleted and nothing imports them, (2) the admin page redirects into the app and otherwise shows
// no editor, (3) the nurture save still takes the shared layout write decision and the app's series screen still
// saves through the nurture actions (LIVE-1061's consequences).
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

const bad = []
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
const DIR = 'app/(main)/admin/marketing/nurture'
for (const f of ['nurture-client.tsx', 'step-block-editor.tsx']) if (existsSync(join(DIR, f))) bad.push(`${DIR}/${f} still exists`)
const walk = (d, out = []) => {
  for (const e of readdirSync(d, { withFileTypes: true })) {
    const p = join(d, e.name)
    if (e.isDirectory()) walk(p, out)
    else if (/\.(ts|tsx)$/.test(e.name)) out.push(p)
  }
  return out
}
for (const f of ['app', 'components', 'lib', 'modules'].flatMap((d) => walk(d))) {
  if (/from ['"][^'"]*\/(nurture-client|step-block-editor)['"]/.test(code(read(f)))) bad.push(`${f} still imports the old nurture editor`)
}
const page = code(read(`${DIR}/page.tsx`))
if (!page.includes('if (appSlug) redirect(`/spaces/${appSlug}/email/sequences`)')) bad.push('the nurture page does not open the app')
if (/NurtureManager|StepBlockEditor|NodeEmailCanvasEditor/.test(page)) bad.push('the nurture page still draws an editor')
if (!read(`${DIR}/actions.ts`).includes('prepareEmailLayoutWrite')) bad.push('the nurture save skips the shared layout write decision')
if (!/from '@\/app\/\(main\)\/admin\/marketing\/nurture\/actions'/.test(read('components/frequency/email/nurture.tsx'))) bad.push('the app series screen does not save through the nurture actions')

// EMAIL-051's consequence: /subscribe confirm still enrolls the subscribe series, and the app lists that series.
if (!/enrollInNurture\(\{ contactId: result\.contactId, email, persona: SUBSCRIBE_NURTURE_KEY \}\)/.test(read('app/(marketing)/subscribe/confirm/actions.ts'))) bad.push('confirm does not enroll the subscribe series')
const series = read('lib/spaces/email-nurture.ts')
if (!/listSequencesWithStats\(/.test(series) || !/persona === SUBSCRIBE_NURTURE_KEY/.test(series)) bad.push('the app does not list the subscribe series')

if (bad.length) {
  console.error(`EMAIL-214 FAILED:\n - ${bad.join('\n - ')}`)
  process.exit(1)
}
console.log('EMAIL-214 ok: the old nurture editor is gone; the series are written in the Email app only')
