#!/usr/bin/env node
// JRN-046 (owner 2026-12-15: "bounce around onboarding lessons without finishing each in order.
// Hosts should be able to set a strict order or not"): the rebuilt Course page lists the steps of
// every week that is open, each one a link, so a learner can jump to any of them; when the host
// asks for steps in order, a step that waits says what it opens after and is not a link. Fails when
// the page stops reading the shared order (lib/journeys/step-order.ts) or hides open weeks' steps.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-046: ${m}`); process.exit(1) }
const code = (s) => s.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const page = code(read('app/(main)/journeys/[slug]/learn/page.tsx'))
if (!/stepOrder=\{r\.stepOrder\}/.test(page)) fail('the Course page does not hand the Journey\'s step order to the rebuilt view.')

const body = code(read('components/journey/v3/course-body.tsx'))
if (!/orderWaitingOn\(tree, stepOrder\)/.test(body)) fail('the rebuilt Course page does not read the shared step order.')
if (!/`Opens after \$\{titleOf\(after\)\}`/.test(body)) fail('a step that waits does not say what it opens after.')
if (!/\{after \? \(\s*<span className="wait">/.test(body)) fail('a step that waits is still a link.')
if (!/isCurrent \|\| \(!lock\.locked && !p\.complete && steps\.some\(\(l\) => !waitingOn\.has\(l\.id\)\)\)/.test(body)) fail('an open week other than the current one does not list its steps to jump to.')
if (/name="(lock|clock)"/.test(body)) fail('the rebuilt Course page draws a lock mark.')
