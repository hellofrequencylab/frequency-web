import assert from 'node:assert/strict'
import { workshop, outlineMap, outlineRows, mapImage } from '../../lib/mindmap-studio/guest.ts'
import { readMap } from '../../lib/mindmap-studio/model.ts'

const doc=outlineMap(workshop)
const copy=readMap(JSON.parse(JSON.stringify(doc)))
assert.deepEqual(outlineRows(copy).map(n=>n.depth),[0,1,2,2,1,2])
const image=mapImage(copy)
for (const n of copy.ideas) assert.ok(image.includes(n.label))
