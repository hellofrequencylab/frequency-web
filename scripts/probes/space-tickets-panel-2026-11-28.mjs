// The Space Tickets panel shows event ticket sales (owner ask 2026-11-27: "Space owners should
// easily be able to see and manage tier ticket holders from every relevant surface").
//   LIVE-2568  the Tickets panel lists the Space's latest event ticket sales and links to Orders.
// Each check reads the code that decides the consequence (comments stripped).
import { readFileSync } from 'node:fs'

const id = process.argv[2]
const bad = []
const read = (f) => {
  try {
    return readFileSync(f, 'utf8')
  } catch {
    bad.push(`cannot read ${f}`)
    return ''
  }
}
const code = (t) => t.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{\/\*[\s\S]*?\*\/\}/g, '').replace(/^\s*\/\/.*$/gm, '')

if (id === 'LIVE-2568') {
  const panel = code(read('app/(main)/spaces/[slug]/settings/tickets/section.tsx'))
  if (!panel.includes('<EventTicketSales spaceId={space.id} slug={space.slug} />')) bad.push('the Tickets panel says nothing about event ticket sales')
  if (!panel.includes('listSpaceTicketAndDonationSales(spaceId')) bad.push('the panel does not read the Space’s ticket sales')
  if (!panel.includes('/settings/shop?tab=orders')) bad.push('the panel does not link to Orders')
} else {
  bad.push(`unknown row ${id}`)
}

if (bad.length) {
  console.error(`${id}: FAIL\n- ${bad.join('\n- ')}`)
  process.exit(1)
}
console.log(`${id}: ok`)
