// LIVE-4983: Space Shop settings connects the Space's own NMI and OpenNode accounts, proves the keys with a $0 check, and lets the owner disconnect. Fails until the files and markers below exist.
import { existsSync, readFileSync, readdirSync } from 'node:fs'
const bad = []
function has(path, text) {
  if (path.endsWith('migrations')) return readdirSync(path).some((f) => f.endsWith('.sql') && readFileSync(path + '/' + f, 'utf8').includes(text))
  return existsSync(path) && readFileSync(path, 'utf8').includes(text)
}
if (!has("lib/commerce/providers/connect-actions.ts", "verifyNmiKeys")) bad.push("lib/commerce/providers/connect-actions.ts lacks verifyNmiKeys")
if (!has("lib/commerce/providers/connect-actions.ts", "verifyOpenNodeKey")) bad.push("lib/commerce/providers/connect-actions.ts lacks verifyOpenNodeKey")
if (bad.length) {
  console.error('LIVE-4983: ' + bad.join(' | '))
  process.exit(1)
}
console.log('LIVE-4983: built')
