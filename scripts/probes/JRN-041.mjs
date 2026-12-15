#!/usr/bin/env node
// JRN-041 (owner 2026-12-15, Journey rebuild, Course + Journey nav): on the JOURNEY_V3 switch the
// Course page is Up next, then the week path, with Course and About as two tabs and no dock. Fails
// when the rebuilt page is not behind the switch, forks its own progress, draws the dock, names a
// week with a lock word, or tells the one member looking that nobody is on the Journey.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-041: ${m}`); process.exit(1) }
const code = (s) => s.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const page = read('app/(main)/journeys/[slug]/learn/page.tsx')
if (!/if \(journeyV3Enabled\(asWebRole\(viewer\?\.web_role\)\)\) \{/.test(page)) fail('the Course page does not hand staff and JOURNEY_V3 members the rebuilt view.')
const v3 = page.slice(page.indexOf('if (journeyV3Enabled('), page.indexOf('// Everything after this block') > 0 ? undefined : page.indexOf('\n  }\n', page.indexOf('if (journeyV3Enabled(')))
if (!/<CourseBody\b/.test(v3)) fail('the switch-on branch does not render CourseBody.')
if (/<JourneyDock\b/.test(v3)) fail('the rebuilt Course page still draws the four-tab dock.')
if (!/Math\.max\(\(plan as \{ adopt_count\?: number \}\)\.adopt_count \?\? 0, entry\.enrolled \? 1 : 0\)/.test(page)) fail('an enrolled member can still read "0 people on this Journey".')

const body = code(read('components/journey/v3/course-body.tsx'))
if (!body) fail('components/journey/v3/course-body.tsx is missing.')
if (!/<JourneyTabs active="course"/.test(body)) fail('Course and About are not two tabs on the Course page.')
if (!/whatsLeft\(tree, next\?\.lesson\.id\)/.test(body)) fail('the Course page does not read the shared what\'s-left count.')
if (!/`Opens \$\{opensDay\(/.test(body)) fail('a week still to open does not say the day it opens.')
if (/tree\.percent|mc-ring|ProgressRing|JourneyDock|name="clock"/.test(body)) fail('the rebuilt Course page shows a percentage, a ring, a lock mark or the dock.')
// Member-facing words only: string literals and JSX text, never the code's own names (lock.locked).
const words = [...body.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`]*)`|>([^<>{}]+)</g)].map((m) => m[1] ?? m[2] ?? m[3] ?? m[4] ?? '').join('\n')
if (/\b(locked|unlock|overdue|behind|failed)\b/i.test(words)) fail('the rebuilt Course page uses a word the design rules out (locked, unlock, overdue, behind, failed).')
if (/Phase \$\{|'Phase'|>Phase /.test(body)) fail('the rebuilt Course page calls a week a Phase.')

const tabs = code(read('components/journey/v3/journey-tabs.tsx'))
if (!/Course[\s\S]*About/.test(tabs) || /Focus|Library/.test(tabs)) fail('the Journey tabs are not exactly Course and About.')
