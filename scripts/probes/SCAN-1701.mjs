import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = path => readFileSync(path, 'utf8')
const source = read('lib/marketplace.ts')
assert.match(source, /Array.isArray\(row.details\)/)
assert.ok(source.includes("typeof entry.label === 'string'") && source.includes("typeof entry.value === 'string'"))
assert.equal(source.split('readListing(').length - 1, 4, 'all three listing reads must normalize legacy chips')
assert.ok(read('lib/marketplace/area-geocode.ts').includes("'public-area'"))
assert.match(read('lib/events/nominatim.ts'), /purpose === 'public-area'.*revalidate: 86400.*cache: 'no-store'/)
