// LIVE-2733. The creator call link (the free 10-minute walkthrough, LIVE-2841) lives in one place, lib/events/creator-call.ts.
// The operator day 1 email used to carry its own copy of the path and service id, so moving the call to
// another service would have left that email pointing at the old one.
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const SERVICE = '480bf0fe-4b07-4ab2-9644-5841c05ddfe4'
const HOME = 'lib/events/creator-call.ts'
const walk = (dir, out = []) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name)
    if (e.isDirectory()) { if (e.name !== 'node_modules' && !e.name.startsWith('.')) walk(p, out) }
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p)
  }
  return out
}
const stray = ['lib', 'app', 'components'].flatMap((d) => walk(d)).filter((f) => f !== HOME && readFileSync(f, 'utf8').includes(SERVICE))
if (stray.length) {
  console.error(`LIVE-2733: the creator call's service id is written outside ${HOME}: ${stray.join(', ')}`)
  process.exit(1)
}
if (!readFileSync(HOME, 'utf8').includes(SERVICE)) {
  console.error(`LIVE-2733: ${HOME} no longer holds the creator call, so nothing here can say where it lives`)
  process.exit(1)
}
console.log('LIVE-2733: the creator call link is written in one place')
