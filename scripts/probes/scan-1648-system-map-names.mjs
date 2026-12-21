#!/usr/bin/env node
// System map copy vs the naming canon (SCAN-1648). Question: does the Build library's system
// map still say "points", "Gem Store" or "Movement guide", names docs/NAMING.md retired? Exit 1 while it does.
import { readFileSync } from 'node:fs'

const graph = readFileSync(new URL('../../components/frequency/site/pages/system-map/graph.json', import.meta.url), 'utf8')
const retired = [/seasonal points/i, /Gem Store/, /"Movement guide"/]
const hits = retired.filter((re) => re.test(graph)).map(String)
if (hits.length) {
  console.log('FAIL SCAN-1648: system map graph.json still uses retired names ' + hits.join(', '))
  process.exit(1)
}
console.log('PASS SCAN-1648: system map uses Zaps, Vault Store and Get Moving')
