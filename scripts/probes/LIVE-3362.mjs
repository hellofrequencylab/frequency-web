#!/usr/bin/env node
// LIVE-3362 (owner 2026-12-09: "Get the theme kit system ready to load the meld design system and templates in.").
// Pins the consequence: the Meld design system has an intake folder whose rules name where every kind of file
// lands (theme targets, and the Program kit pictures byte for byte in public/programs/meld/), the Program kit has
// image slots for the Season kit pieces (cover, mark, flyer, table card, session post, lesson card), a kit picture
// can be uploaded straight into its slot, and the intake procedure says how a Program's export goes in.
import { existsSync, readFileSync } from 'node:fs'

const r = (p) => readFileSync(p, 'utf8')
const bad = []

const dir = 'docs/design-systems/meld'
for (const f of ['rules.json', 'inventory.json', 'tokens.json', 'copy.json', 'baseline.json', 'theme.manifest.json', 'role-coverage.json']) {
  if (!existsSync(`${dir}/${f}`)) bad.push(`${dir}/${f} is missing`)
}
if (existsSync(`${dir}/rules.json`)) {
  const rules = JSON.parse(r(`${dir}/rules.json`))
  if (rules.repoThemeId !== 'meld') bad.push('the Meld rules do not name the theme id meld')
  const kit = (rules.rules ?? []).find((x) => x.glob === 'program-kit/**')
  if (!kit || kit.kind !== 'asset' || kit.target !== 'public/programs/meld/{base}') bad.push('Program kit pictures have no byte-for-byte home in public/programs/meld/')
  for (const t of ['lib/theme/meld.ts', 'components/sites/meld-css.ts', 'components/sites/meld-site.tsx', 'lib/theme/meld-kit-email.ts', 'components/spotlight/meld-kit-layouts.tsx']) {
    if (!(rules.rules ?? []).some((x) => x.target === t || (x.targets ?? []).includes(t))) bad.push(`no Meld rule lands on ${t}`)
  }
}
if (existsSync(`${dir}/theme.manifest.json`)) {
  const m = JSON.parse(r(`${dir}/theme.manifest.json`))
  if (m.id !== 'meld' || m.status !== 'hidden') bad.push('the Meld manifest is not a hidden draft')
}

const kit = r('lib/programs/kit.ts')
for (const slot of ['cover', 'mark', 'flyer', 'table_card', 'session_post', 'lesson_card']) {
  if (!new RegExp(`key: '${slot}', label: '[^']+', kind: 'image'`).test(kit)) bad.push(`the Program kit has no image slot ${slot}`)
}

const form = r('components/admin/program-library/kit-slot-form.tsx')
if (!form.includes('<ImageUpload')) bad.push('a Program kit picture cannot be uploaded into its slot')

const intake = r('docs/DESIGN-SYSTEM-INTAKE.md')
if (!intake.includes("## A Program's design system")) bad.push('the intake procedure does not say how a Program design system goes in')

if (bad.length) {
  console.error(`LIVE-3362 FAIL:\n  - ${bad.join('\n  - ')}`)
  process.exit(1)
}
console.log('LIVE-3362 ok: the Meld design system and its Program kit pictures have a place to land')
