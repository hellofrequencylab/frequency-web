// Offline exercise of pause, schedule integrity and stale report handling.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import ts from 'typescript'
import vm from 'node:vm'

const src = readFileSync('lib/flowweb/routines.ts','utf8')
const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } }).outputText
const writes = []
let scope = null
const broken = { id: 'malformed', space_id: 'studio', created_by: 'old', updated_at: '2026-01-01T00:00:00.000Z', enabled: true,
  action_type:'flowweb.review', trigger_event:'flowweb.clock', action_config:{ id:'today', version:1, zone:'UTC', due:'bad' } }
function from(table) {
  assert.equal(table, 'flowweb_owner_reviews')
  const filters = {}
  let patch
  return {
    update(fields) { patch = fields; writes.push({fields, filters}); return this },
    select() { return this }, order() { return this }, limit() { return this }, lte() { return this },
    eq(k,v) { filters[k]=v; return this },
    maybeSingle() { return Promise.resolve({error:null, data:{...broken, ...patch}}) },
    then(resolve) { resolve({error:null, data:[broken]}) },
  }
}
const deps = {
  'server-only':{}, 'node:crypto':{createHash},
  '@/lib/supabase/admin':{createAdminClient:()=>({from})},
  '@/lib/spaces/store':{getSpaceById:async()=>scope},
  '@/lib/spaces/entitlements':{getSpaceCapabilities:async()=>({canEditProfile:true})},
  '@/lib/spaces/automation-access':{spaceAutomationAllowed:async()=>true},
  '@/lib/spaces/counted-meters':{}, '@/lib/time/zone':{resolveZone:()=> 'UTC'},
  './recipes':{runRecipe:()=>assert.fail('No access to this recipe')},
  './routines-time':{isRoutineId:id=>id==='today'},
}
const api = {}
vm.runInNewContext(js, {exports:api,require:id=>deps[id]})
const owner = {spaceId:'studio',actor:'old',zone:'UTC'}
assert.equal(await api.pauseRoutines(owner),false,'Revoked ownership must block pause-all before any mutation')
assert.equal(writes.length,0)
scope = {id:'studio',ownerProfileId:'old',status:'active'}
const result = await api.runDueRoutines(1,()=>false)
assert.equal(result.paused,1)
assert.equal(writes[0].fields.enabled,false)
for(const key of ['id','created_by','space_id','updated_at','enabled']) assert.equal(writes[0].filters[key],broken[key])
console.log('LIVE-4575 owner recheck and bounded invalid-row recovery passed.')
