import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
const page = readFileSync('app/(main)/events/[slug]/manage/page.tsx', 'utf8')
assert.ok(page.indexOf('if (!caps.has(') >= 0 && page.indexOf('gatheringInvitation(event, actorId') > page.indexOf('if (!caps.has('))
assert.match(page, /<GatheringLinks links=\{invitation.links\}/)
const links = readFileSync('components/launch/gathering-links.tsx', 'utf8')
assert.match(links, /navigator.clipboard.writeText/)
assert.match(links, /<input readOnly/)
assert.doesNotMatch(links, /fetch\(|navigator.share|mailto:|\.insert\(/)
