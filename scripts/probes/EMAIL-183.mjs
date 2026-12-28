// EMAIL-183: an opened draft drops the big "Email" page title (screen D3); the designer header names the email as the h1.
import { readFileSync, existsSync } from 'node:fs'
const read = (p) => (existsSync(p) ? readFileSync(p, 'utf8') : '')
const page = read('app/(main)/spaces/[slug]/marketing/page.tsx')
const ws = read('components/admin/email-studio/workspace.tsx')
const fails = []
if (!/title=\{designerOwnsHeader \? undefined : 'Email'\}/.test(page)) fails.push('page title still shows over an opened draft')
if (!/designerOwnsPage && backHref \? \([\s\S]{0,900}<h1 /.test(ws)) fails.push('designer header has no h1 naming the email')
if (fails.length) {
  console.error('EMAIL-183: ' + fails.join('; '))
  process.exit(1)
}
console.log('EMAIL-183: an opened draft starts with its own header')
