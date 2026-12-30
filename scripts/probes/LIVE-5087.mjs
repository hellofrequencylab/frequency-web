import assert from 'node:assert/strict'
import { staticTarget } from '../../lib/qr/static-target.ts'
assert.equal(staticTarget('https://example.org/shop').href,'https://example.org/shop')
for (const target of ['javascript:void(0)','//example.org','https://example.org@other.org','https://localhost','https://127.0.0.1']) assert.equal(staticTarget(target),null)
