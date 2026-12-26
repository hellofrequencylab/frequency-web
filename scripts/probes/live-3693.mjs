#!/usr/bin/env node
// LIVE-3693: the Frequency COO Job Description is a gated /build library page on a Job descriptions shelf,
// with its PDF, the owner's copy verbatim, and links both ways with the COO role page.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const fail = (m) => { console.error(m); process.exit(1) }
const dir = 'app/(brief)/build/governance/coo/job-description'
if (!existsSync(`${dir}/page.tsx`)) fail('no /build/governance/coo/job-description page')
const page = readFileSync(`${dir}/page.tsx`, 'utf8')
if (!/buildGate\('coo-job'\)/.test(page)) fail('the job description page is not behind the library gate as coo-job')
if (!/LINK_ONLY_ROBOTS/.test(page)) fail('the job description page is not link-only')
const ts = readFileSync(`${dir}/jd-html.ts`, 'utf8')
const html = eval(ts.slice(ts.indexOf('=', ts.indexOf('COO_JOB_HTML')) + 1).trim().replace(/;\s*$/, ''))
for (const line of [
  'The Janitor holds the ground and the COO moves the energy.',
  'An owner, not an employee.',
  'Mindless, MoFlow, Meld, Wildheart, Hearts on Fire and the Celestial Table',
  '40 paid Founding Members on yearly plans, 20 outside hosts with weekly RSVPs, and $20,000 in monthly recurring revenue.',
  'The pre-operating agreement sets out the terms.',
  'The revolution is not the moment the system collapses. It is the thing that catches people when it does.',
]) if (!html.includes(line.replace(/'/g, '&#x27;')) && !html.includes(line)) fail(`job description is missing: ${line}`)
if (!html.includes('/downloads/frequency-coo-job-description.pdf')) fail('the page does not offer the PDF')
if (!existsSync('public/downloads/frequency-coo-job-description.pdf')) fail('the PDF is missing')
if (!/frequency-coo-job-description\.pdf'[^}]*X-Robots-Tag/.test(readFileSync('next.config.ts', 'utf8'))) fail('the PDF has no noindex header')
const coo = readFileSync('app/(brief)/build/governance/coo/coo-html.ts', 'utf8')
if (!coo.includes('/build/governance/coo/job-description')) fail('the COO role page does not link to the job description')
const seed = readdirSync('supabase/migrations').filter((f) => f.endsWith('.sql')).map((f) => readFileSync(`supabase/migrations/${f}`, 'utf8')).join('\n')
if (!/\('jobs', 'Job descriptions'/.test(seed) || !/\('coo-job', 'jobs', 'page'/.test(seed)) fail('no Job descriptions shelf or coo-job item seeded')
console.log('LIVE-3693 ok')
