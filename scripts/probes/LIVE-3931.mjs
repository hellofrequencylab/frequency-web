#!/usr/bin/env node
// LIVE-3931: the /build/governance Personnel table names who holds each filled seat and links their team
// profile (owner 2026-12-15: "Instead of Filled for Janitor, link Daniel Tyack's team profile. Add Emily as
// the COO"). Consequence measured on the rendered markup: the Janitor and COO status cells are links to
// /team/people/<profile id> for Daniel Tyack and Emily Rajcic, and no page in the governance set still
// calls the COO an open seat.
import { readFileSync } from 'node:fs'
const html = (f, name) => {
  const ts = readFileSync(f, 'utf8')
  return eval(ts.slice(ts.indexOf('=', ts.indexOf(`export const ${name}`)) + 1).trim().replace(/;\s*$/, ''))
}
const DANIEL = '/team/people/c1d40f58-318b-4c7b-a331-21788d632fc9'
const EMILY = '/team/people/fe736a9c-c592-440f-b5a0-2e729ac2986e'
const fail = []
const gov = html('app/(brief)/build/governance/governance-html.ts', 'GOVERNANCE_HTML')
const coo = html('app/(brief)/build/governance/coo/coo-html.ts', 'COO_HTML')
const jd = html('app/(brief)/build/governance/coo/job-description/jd-html.ts', 'COO_JOB_HTML')
const row = (label) => (gov.match(new RegExp(`<tr><th scope="row">(?:<a[^>]*>)?${label}[\\s\\S]*?</tr>`)) || [''])[0]
const janitor = row('Janitor, acting as Vision Steward')
const cooRow = row('Chief Operating Officer')
if (!janitor.includes(`href="${DANIEL}"`)) fail.push('Janitor row does not link Daniel Tyack\'s team profile')
if (/>Filled</.test(janitor)) fail.push('Janitor row still reads Filled')
if (!cooRow.includes(`href="${EMILY}"`) || !cooRow.includes('Emily Rajcic')) fail.push('COO row does not show Emily Rajcic linked to her team profile')
if (/chip open/.test(cooRow)) fail.push('COO row still Open')
for (const [name, h] of [['governance', gov], ['coo', coo], ['job description', jd]]) if (/Open seat/.test(h)) fail.push(`${name} page still says Open seat`)
if (/Only one position is filled|One position is filled/.test(gov)) fail.push('governance still says only one position is filled')
if (!coo.includes(`href="${EMILY}"`)) fail.push('COO page does not name Emily Rajcic as holder')
if (/kicker: 'Open seat'/.test(readFileSync('app/(brief)/build/build-pages.ts', 'utf8'))) fail.push('/build index card still says Open seat')
if (fail.length) { console.error('LIVE-3931 FAIL\n- ' + fail.join('\n- ')); process.exit(1) }
console.log('LIVE-3931 ok')
