// BOOK-036: a Shear Karma Book link that names one service still opens that service on Frequency. Fails when
// the Book page sends the Space to its website calendar without first checking for `?service=<id>`.
import { readFileSync } from 'node:fs'
const page = readFileSync('app/(main)/spaces/[slug]/(profile)/book/page.tsx', 'utf8')
const bad = []
const guards = [...page.matchAll(/if \(([^\n]*)space\.slug === 'shearkarma'[^\n]*\) \{/g)]
if (!guards.length) bad.push('the Collective redirect is gone from the Book page')
if (guards.some((m) => !/!serviceId &&/.test(m[1]))) bad.push('a link naming a service is sent to the website calendar')
if (!/<EntityCta serviceId=\{serviceId\} startsAt=\{startsAt\} \/>/.test(page)) bad.push('the booking surface is not given the service and time')
if (bad.length) {
  console.error('BOOK-036: ' + bad.join(' | '))
  process.exit(1)
}
console.log('BOOK-036: service links open their service; the plain Book door opens the Collective calendar')
