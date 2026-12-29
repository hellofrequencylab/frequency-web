// EMAIL-190: the Email app is built from the handoff canvas's own kit and frame, not old screens restyled.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const fail = (m) => {
  console.error(`EMAIL-190: ${m}`)
  process.exit(1)
}
const installer = read('scripts/install-frequency-design.mjs')
if (!/email:\s*\['templates\/email\/email\.css'\]/.test(installer)) fail('the canvas email.css is not a design kit')
const kit = read('app/themes/frequency/kit-email.css')
if (!kit.includes('[data-kit="email"] .nav a.n.on') || !kit.includes('[data-kit="email"] .tabb a')) fail('kit-email.css is not the canvas kit')
const frame = read('components/frequency/email/frame.tsx')
for (const cls of ['className="em app"', 'className="rail"', 'className="nav"', '<EmailTabBar']) if (!frame.includes(cls)) fail(`the frame lacks ${cls}`)
const home = read('components/frequency/email/home.tsx')
for (const s of ['Needs you', 'Coming up', 'Last 30 days', 'Sequences running', 'What do you want to send first?']) if (!home.includes(s)) fail(`Home lacks "${s}"`)
if (!read('app/(main)/spaces/[slug]/email/page.tsx').includes('EmailHomeScreen')) fail('no Email app Home route')
if (!/\|email\)\(\\\/\|\$\)\)/.test(read('lib/nav/console-route.ts'))) fail('/email is not a console route, so the member shell wraps it')
console.log('EMAIL-190: the Email app frame and Home are built from the handoff canvas kit')
