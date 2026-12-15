#!/usr/bin/env node
// JRN-042 (owner 2026-12-15: "Create clear progress indicators on everything"): the rebuilt Library
// and Course both say how much of the whole Journey is done, in words and as a bar, from the same
// required-step totals. Fails when either view loses the line, counts for itself, or a week on the
// Course path stops saying how many steps it still asks for.
import fs from 'node:fs'

const read = (p) => (fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '')
const fail = (m) => { console.error(`JRN-042: ${m}`); process.exit(1) }
const code = (s) => s.replace(/\/\/.*$/gm, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/\/\*[\s\S]*?\*\//g, '')

const part = code(read('components/journey/v3/steps-done.tsx'))
if (!part) fail('components/journey/v3/steps-done.tsx is missing.')
if (!/of \{total\} \{total === 1 \? 'step' : 'steps'\} done/.test(part)) fail('the count does not read "N of M steps done".')
if (!/className="bar"/.test(part)) fail('the count has no bar.')

const progress = code(read('lib/journeys/progress.ts'))
if (!/stepsDone: tree\.doneRequired,\s*stepsTotal: tree\.totalRequired,/.test(progress)) fail('a member\'s Journey progress does not carry the required steps done and in all.')

const library = code(read('components/journey/v3/library-body.tsx'))
if (!/<StepsDone done=\{j\.stepsDone \?\? 0\} total=\{j\.stepsTotal \?\? 0\} \/>/.test(library)) fail('a Library card does not show how much of the Journey is done.')

const course = code(read('components/journey/v3/course-body.tsx'))
if (!/<StepsDone done=\{tree\.doneRequired\} total=\{tree\.totalRequired\} \/>/.test(course)) fail('the Course head does not show how much of the Journey is done.')
if (!/`\$\{toDo\} left`/.test(course)) fail('a week on the Course path does not say how many steps it still asks for.')

const css = read('app/themes/frequency/members-journey.css')
if (!/\.jy-prog \.bar i \{/.test(css)) fail('the bar has no style.')
