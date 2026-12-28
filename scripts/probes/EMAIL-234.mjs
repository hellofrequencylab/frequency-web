// EMAIL-234: on Messages (canvas S5, a place of its own with a back bar) no Email tab is lit; it used to light Home.
// Fails when the nav's place read lights a tab for /email/messages again.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/spaces/email-app-core.ts', 'utf8')
const bad = []
if (!/export function emailAppTabOf\(pathname: string \| null \| undefined\): EmailAppTab \| null \{/.test(src)) bad.push('the place read always names a tab')
if (!src.includes("if (m?.[1] === 'messages') return null")) bad.push('Messages lights a tab')
if (bad.length) {
  console.error('EMAIL-234: ' + bad.join(' | '))
  process.exit(1)
}
console.log('EMAIL-234: Messages lights no Email tab')
