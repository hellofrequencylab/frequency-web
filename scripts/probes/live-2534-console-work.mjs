// LIVE-2534 probe: the Console has one page that rolls up what needs you from the Frequency root Space and
// every Space the viewer runs, reachable from the Platform menu. Since SCAN-1400 (owner approved the
// rewrite, 2026-11-29) that page is Today (/admin/today), read through the shared needs-you model, and
// /admin/work sends there.
import { readFileSync, existsSync } from 'node:fs'

const fail = (m) => { console.error(`LIVE-2534: ${m}`); process.exit(1) }
if (!/\{ source: '\/admin\/work', destination: '\/admin\/today'/.test(readFileSync('next.config.ts', 'utf8'))) fail('/admin/work does not send to /admin/today in next.config.ts')
if (!/loadNeedsYou\(\{[^}]*scope: \{ all: true, includeRoot: true \}/.test((existsSync('app/(main)/admin/today/page.tsx') ? readFileSync('app/(main)/admin/today/page.tsx', 'utf8') : '')) || !/import \{ consoleSpaces \} from '\.\/rollup'[\s\S]*consoleSpaces\(/.test(readFileSync('lib/work/needs-you.ts', 'utf8'))) fail('Console Today does not read the shared needs-you model across the Frequency Space and every Space the viewer runs')
const loader = readFileSync('lib/work/rollup.ts', 'utf8')
if (!/loadRootSpaceId\(/.test(loader)) fail('the rollup leaves out the Frequency root Space')
if (!/listOperatedSpaces\(/.test(loader)) fail('the rollup leaves out the Spaces the viewer runs')
const studio = readFileSync('lib/nav/studio.ts', 'utf8')
if (!/id: 'today', href: '\/admin\/today'/.test(studio) || /id: 'work', href: '\/admin\/work'/.test(studio)) fail('no Today leaf in the studio catalog, or the Work leaf is still there')
const platform = studio.split("href: '/admin/operations', label: 'Platform'")[1]?.split('\n  },')[0] ?? ''; if (!/\{ leaf: 'today' \}/.test(platform) || /\{ leaf: 'work' \}/.test(platform)) fail('the Platform menu has no Today leaf at /admin/today, or still lists Work')
console.log('LIVE-2534: the Console Today rollup is wired')
