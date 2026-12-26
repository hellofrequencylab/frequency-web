// LIVE-4857 (ADR-2041): a Space-run Program's Chapters list themselves. The Chapters screen is one
// read-only list, the Enrollment screen only redirects there, the member list no longer applies a
// manager's hide/order/waiting decisions, and the Channel page no longer swaps Start a Chapter for
// a "closed" line. Exits 1 with the first consequence that does not hold.
import { existsSync, readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-4857: ${m}`); process.exit(1) }
const code = (f) => {
  if (!existsSync(f)) fail(`${f} is missing`)
  return readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')
}
const DIR = 'app/(main)/spaces/[slug]/settings/program'

const chapters = code(`${DIR}/chapters/page.tsx`)
if (/<form\b/.test(chapters)) fail('the Chapters screen still renders a form')
if (/chapter-actions/.test(chapters)) fail('the Chapters screen still imports the management actions')
if (!chapters.includes('Every published Circle running your Program is a Chapter.')) fail('the Chapters screen does not say Chapters list themselves')
if (existsSync(`${DIR}/chapter-actions.ts`)) fail('the hide/reorder/enrollment server actions still exist')

const enrollment = code(`${DIR}/enrollment/page.tsx`)
if (!/redirect\(`\/spaces\/\$\{slug\}\/settings\/program\/chapters`\)/.test(enrollment)) fail('the Enrollment route does not redirect to Chapters')
if (/<form\b/.test(enrollment)) fail('the Enrollment route still renders a form')

const screen = code(`${DIR}/program-screen.tsx`)
if (/enrollment/i.test(screen.replace(/Enrollment retired/g, ''))) fail('the Program screen links still offer Enrollment')

const programs = code('lib/channels/programs.ts')
const load = programs.slice(programs.indexOf('async function loadChapters'), programs.indexOf('export function rankChaptersNear'))
if (!load.includes("in('status', ['forming', 'active'])")) fail('loadChapters no longer reads every published Circle')
if (/readChapterListings|orderChapters|chapterListingState/.test(load)) fail('loadChapters still applies listing hide/order')
if (/readProgramEnrollment/.test(programs)) fail('startChapter still refuses on closed enrollment')
if (!/is_active\)\s*throw new ProgramRefusal\(NOT_TAKING_CHAPTERS\)/.test(programs)) fail('a paused Program no longer refuses a new Chapter')

const channel = code('app/(main)/channels/[id]/page.tsx')
if (/closedToNewChaptersLine|readProgramEnrollment|ChaptersClosedLine/.test(channel)) fail('the Channel page still reads enrollment or shows a closed line')
if ((channel.split('<StartChapterButton').length - 1) !== 2) fail('the Channel page no longer offers Start a Chapter in both places')

console.log('LIVE-4857: Chapters list themselves; no hide, reorder or enrollment control is left, and pause still refuses')
