#!/usr/bin/env node
// SEC-070: two staff saving Vera's autonomy tuning at once cannot turn a send category back on.
// Aikido AI code audit 2026-12-28 (split from SEC-061): saveAutonomyTuning read the tuning, merged the
// patch and upserted the whole blob, so a caps save that read before a category switch-off wrote the
// category back ON. Consequence measured: the save writes with a compare-and-set on the stored value it
// merged over (re-reading on a miss), never a blind upsert, and a failed read throws instead of
// falling back to defaults.
import { readFileSync } from 'node:fs'
const src = readFileSync('lib/ai/vera/autonomy-config.ts', 'utf8')
const at = src.indexOf('export async function saveAutonomyTuning(')
const body = src.slice(at, src.indexOf('\n}\n', at))
const fail = []
if (at < 0) fail.push('saveAutonomyTuning not found')
if (/setPlatformSetting\(|\.upsert\(/.test(body)) fail.push('the tuning is still written with a blind upsert')
if (!/\.eq\('value', stored \?\? ''\)\s*\n\s*\.select\('key'\)/.test(body)) fail.push('the tuning write is not compare-and-set on the value it merged over')
if (/getAutonomyTuning\(\)/.test(body)) fail.push('the save merges over the fail-safe read, which can fall back to defaults')
if (!/if \(readErr\) throw/.test(body)) fail.push('a failed read does not stop the save')
if (fail.length) {
  console.error('SEC-070 FAIL:\n  ' + fail.join('\n  '))
  process.exit(1)
}
console.log('SEC-070 ok')
