// LIVE-2842: every FlowWeb lead is a Deal from the moment it arrives (owner card 2026-12-02, "Yes, Deals at
// Lead now", replacing LIVE-2723's open-on-reply), so Daniel can write to them from Deals. Fails on the tree
// before: the sync handed only replies and declines to the pipeline, and onFlowwebLead returned on anything
// that was not a reply. Checks: the sync hands every lead over with whether a note was sent; a fresh lead
// opens a deal and stays at the first stage; a sent note moves it to Contacted; only a reply adds the to-do.
import { readFileSync } from 'node:fs'

const io = readFileSync('lib/flowweb/crm-io.ts', 'utf8')
const deal = readFileSync('lib/crm/creator-deal.ts', 'utf8')
const fn = deal.slice(deal.indexOf('export async function onFlowwebLead('))
const bad = []
if (/if \(item\.repliedAt \|\| item\.declinedAt\) \{\s*await import\('@\/lib\/crm\/creator-deal'\)/.test(io)) bad.push('the FlowWeb sync still opens a deal only on a reply')
if (!/sent: !!item\.sentAt/.test(io)) bad.push('the sync does not say whether a FlowWeb note went out')
if (/if \(!input\.replied\) return\s*\n\s*const spaceId/.test(fn)) bad.push('a FlowWeb lead that has not replied never becomes a deal')
if (!/if \(!input\.sent && !input\.replied\) return\s*\n\s*await moveCreatorDeal\(spaceId, deal, 'contacted'\)/.test(fn)) bad.push('a fresh FlowWeb lead does not stay at Lead, or a sent note does not move it to Contacted')
if (!/await moveCreatorDeal\(spaceId, deal, 'contacted'\)\s*\n\s*if \(!input\.replied\) return/.test(fn)) bad.push('the reply to-do is not limited to a reply')
if (bad.length) {
  console.error(bad.map((b) => `✗ ${b}`).join('\n'))
  process.exit(1)
}
console.log('✓ LIVE-2842: every FlowWeb lead is a Deal from arrival')
