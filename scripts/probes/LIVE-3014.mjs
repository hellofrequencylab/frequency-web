// LIVE-3014: Deal email links are Frequency /q short links, never long tracked addresses (owner 2026-12-02).
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`✗ LIVE-3014: ${m}`); process.exit(1) }
const mod = readFileSync('lib/crm/outreach-short-link.ts', 'utf8')
// The fill moved to lib/crm/deal-drafts.ts (LIVE-2778), shared by the drawer and the morning run.
const act = readFileSync('app/(main)/spaces/[slug]/settings/calendar/deal-email-actions.ts', 'utf8') + readFileSync('lib/crm/deal-drafts.ts', 'utf8')
if (!/export async function outreachShortLink/.test(mod)) fail('no outreachShortLink')
if (!/from\('qr_codes'\)/.test(mod) || !/shortLinkUrl\(/.test(mod)) fail('short links do not use the qr_codes /q system')
if (!/destination_type: 'url'/.test(mod)) fail('short link is not a url code')
if (!/function plain\(/.test(mod)) fail('no plain fallback without tags')
if (!/outreachShortLink\(/.test(act)) fail('the Deal composer does not shorten its links')
if (/fillDealTemplate\(t, \{[^}]*links\.callLink/.test(act)) fail('the template is still filled with the tagged links')
console.log('✓ LIVE-3014: Deal email links are Frequency short links, tags kept behind /q')
