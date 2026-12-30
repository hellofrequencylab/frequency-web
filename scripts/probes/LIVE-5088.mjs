import assert from 'node:assert/strict'
import { fundRequested } from '../../lib/spaces/give-intent.ts'
assert.equal(fundRequested('1',null),true)
assert.equal(fundRequested('1','service'),false)
for (const bad of [undefined, 'yes', '0', ['1','0']]) assert.equal(fundRequested(bad,null),false)
