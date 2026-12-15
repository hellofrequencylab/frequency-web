// LIVE-3931 probe: on a Network website, a typed Frequency address opens on Frequency, a circle card can carry its own
// link, and the header search sends chapters, circles and events to Frequency instead of a Home-only anchor.
import { readFileSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-3931: ${m}`); process.exit(1) }
const block = readFileSync('components/page-editor/blocks/network.tsx', 'utf8')
if (!/if \(links\?\.origin && raw\.startsWith\(`\$\{links\.origin\}\/`\)\) return raw/.test(block)) fail('a typed Frequency address is folded onto the site')
if ((block.match(/: hrefOf\(str\(c\.href\), metadata\)/g) ?? []).length < 2) fail('a circle card cannot carry its own link')
if (!/href: text\('Or a link'/.test(block)) fail('the circle link has no editor field')
const page = readFileSync('components/sites/site-page.tsx', 'utf8')
if (/href: `\$\{home0\}#(chapters|circles|events)`/.test(page)) fail('the header search still points chapters, circles or events at a Home-only anchor')
const footer = readFileSync('lib/sites/site-footer.ts', 'utf8')
if (!/if \(m\[1\] !== links\.slug\) return `\$\{origin\}\$\{href\}`/.test(footer)) fail('a chapter path in the footer lands on the site Home')
if (!/cartHref=\{`\$\{home0\}\/#merch`\}/.test(page)) fail('the cart still points at #merch on pages that have no merch section')
console.log('LIVE-3931: Network website links reach Frequency')
