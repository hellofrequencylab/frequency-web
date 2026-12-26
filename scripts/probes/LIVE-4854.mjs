// LIVE-4854 (ADR-2041): Programs stay on the Channels page but in their own labelled group, never mixed
// in with the topics. Consequence held on both boards: the member /channels board and the public
// /discover/topics page split Programs out first and mark each one "Program".
// Run: node scripts/probes/LIVE-4854.mjs
import fs from 'node:fs'

const read = (p) => fs.readFileSync(p, 'utf8')
const bad = []
const forum = read('lib/channels/forum-index.ts')
if (!/template_id, owner_space_id'\)/.test(forum)) bad.push('the Channels board does not read which rows are Programs')
if (!/export function splitPrograms/.test(forum)) bad.push('no splitPrograms on the Channels board')
const body = read('components/frequency/members/channels/channels-body.tsx')
if (!/const \{ programs, topics: channels \} = splitPrograms\(all\)/.test(body)) bad.push('/channels does not keep Programs out of the Pillar sections')
if (!/id="fq-ch-programs"/.test(body)) bad.push('/channels has no Programs group')
if (!/Start a \{c\.name\} Circle/.test(body)) bad.push('a Program row does not offer Start a [Program] Circle')
const pub = read('app/discover/topics/page.tsx')
if (!/name: 'Programs'/.test(pub) || !/!t\.template_id/.test(pub)) bad.push('/discover/topics does not group Programs apart')
if (!/ch\.template_id \? \['Program'\]/.test(read('components/frequency/site/pages/discover/topics.tsx'))) bad.push('public Program cards carry no Program label')
if (!/eyebrow=\{isProgramChannel \? 'Program' : 'Channel'\}/.test(read('app/(main)/channels/[id]/page.tsx'))) bad.push('a Program page still calls itself a Channel')
if (bad.length) { for (const b of bad) console.error('✗ ' + b); process.exit(1) }
console.log('✓ LIVE-4854: Programs have their own labelled group on the Channels pages')
