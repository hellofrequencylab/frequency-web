#!/usr/bin/env node
// LIVE-991's checks, after ADR-2018 (LIVE-3670): the Vera AI add-on left sale, so the pricing FAQ no longer has a
// "What is the Vera AI add-on?" answer that names Collective and Network. Its Vera check now asks the consequence
// the row cared about (the Vera answer names every plan that carries Vera): "Is Vera included?" says every paid
// plan. Every other LIVE-991 check is unchanged.
import { existsSync, readFileSync } from 'node:fs'

const r = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const miss = []
const faq = r('app/(marketing)/pricing/pricing-faq.ts')
if (/Your own seat is included on every plan\. \$\{seats/.test(faq)) miss.push('the seats FAQ repeats the seat line')
if (!/q: 'Is Vera included\?',\s*\n\s*a: 'Yes\. Vera, the helper inside your tools, comes with every paid plan/.test(faq)) miss.push('the Vera FAQ does not say every paid plan carries Vera')
if (!/takes Network/.test(r('components/frequency/site/pages/spaces/frequency-spaces.tsx'))) miss.push('/spaces cost answer names no plan')
if (!/className="p-only">\{p\}<\/span>\{' '\}/.test(r('components/frequency/site/pages/home/frequency-home.tsx'))) miss.push('home H1 sides run together')
if (!/hasUpcoming \? s\.kindLabel : null/.test(r('components/frequency/site/pages/shared/data.ts'))) miss.push('directory card shows the kind twice')
if (!/title: 'Sign in'/.test(r('app/sign-in/page.tsx'))) miss.push('sign-in title is Title Case')
if (miss.length) {
  console.error('LIVE-991: ' + miss.join('; '))
  process.exit(1)
}
console.log('LIVE-991 ok (after ADR-2018): seats line once, Vera answer covers every paid plan, Network named on /spaces, H1, directory card, sign-in title.')
