#!/usr/bin/env node
// LIVE-3663 probe (supersedes the LIVE-1297 probe, scripts/probes/space-card-view.mjs): a Space's Check in
// > Cards view shows only that Space's cards. The viewer's PERSONAL card is not mounted there (owner
// 2026-12-12: a team member read their own name and link as the Space's card); one link, "Edit your personal card", opens My card.
// Keeps every LIVE-1297 consequence: the Cards view exists, the door view mounts no card section, and the
// Space's cards carry the My card on/off switches.
import { readFileSync, existsSync } from 'node:fs'

const r = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const bad = []
const dir = 'app/(main)/spaces/[slug]/settings/checkin'
const section = r(`${dir}/section.tsx`)
const cardView = section.split("=== 'card')")[1]?.split('// Ensure (create-or-get)')[0] ?? ''
const doorView = section.split('// Ensure (create-or-get)')[1] ?? ''
if (!/key: 'card', label: 'Cards'/.test(r('lib/spaces/offerings.ts'))) bad.push('Check in has no Space card view')
if (!/<MemberCardsSection/.test(cardView)) bad.push("the Cards view does not show the Space's cards")
if (/<MyCardSection|title="Your Crew card"/.test(section)) bad.push("the Space's Cards view still shows the viewer's personal card")
if (!/href="\/crew\/card"/.test(cardView)) bad.push('the Cards view has no link to My card')
if (/<MemberCardsSection|<MyCardSection/.test(doorView)) bad.push('the door view mounts a card section')
if (!/<MyCardsList cards=\{cards\} spaceId=\{space\.id\}/.test(r(`${dir}/member-cards-section.tsx`)))
  bad.push("the Space's cards do not use the My card switches")
if (!/export async function setSpaceCardOn/.test(r('lib/member-cards/actions.ts'))) bad.push('no action switches a Space card')
if (bad.length) {
  console.error('LIVE-3663 probe failed:\n- ' + bad.join('\n- '))
  process.exit(1)
}
console.log("LIVE-3663: a Space's Cards view shows only the Space's cards, with a link to My card")
