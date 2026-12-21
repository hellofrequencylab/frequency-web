import { beforeEach, describe, expect, it, vi } from 'vitest'
import { changeRoutine, loadRoutines, pauseRoutines, runDueRoutines, authorizeRoutineOwner } from './routines'
import { isRoutineId, nextRoutine } from './routines-time'

const f = vi.hoisted(() => ({
  space:vi.fn(), caps:vi.fn(), allowed:vi.fn(), meter:vi.fn(), recipe:vi.fn(),
  rows: [] as Record<string,unknown>[],
}))
vi.mock('@/lib/spaces/store',()=>({getSpaceById:f.space}))
vi.mock('@/lib/spaces/automation-access',()=>({spaceAutomationAllowed:f.allowed}))
vi.mock('@/lib/spaces/counted-meters',()=>({checkActiveAutomationMeter:f.meter}))
vi.mock('@/lib/spaces/entitlements',()=>({getSpaceCapabilities:f.caps}))
vi.mock('./recipes',()=>({runRecipe:f.recipe}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({from:(name:string)=>{
  expect(name).toBe('flowweb_owner_reviews')
  const tests: ((r:Record<string,unknown>)=>boolean)[]=[]
  let insert:Record<string,unknown>|undefined, update:Record<string,unknown>|undefined
  function run(){
    if (insert) {
      if(f.rows.some(r=>r.id===insert!.id))return {data:null,error:{code:'23505'}}
      const saved = {updated_at:'2026-01-01T00:00:00.000Z',...insert}
      f.rows.push(saved)
      return {data:[structuredClone(saved)],error:null}
    }
    const rows=f.rows.filter(r=>tests.every(ok=>ok(r)))
    if(update)for(const row of rows)Object.assign(row,update)
    return {data:structuredClone(rows),error:null}
  }
  const q={
    select:()=>q,order:()=>q,limit:()=>q,
    eq:(key:string,val:unknown)=>{tests.push(row=>row[key]===val);return q},
    lte:(key:string,val:string)=>{expect(key).toBe('action_config->>due');tests.push(row=>(row.action_config as {due:string}).due<=val);return q},
    update:(value:Record<string,unknown>)=>{update=value;return q},
    insert:(value:Record<string,unknown>)=>{insert=value;return q},
    maybeSingle:async()=>{const {data,error}=run();return {data:data?.[0]??null,error}},
    then:(resolve:(r:unknown)=>void)=>resolve(run()),
  }
  return q
}})}))

const owner={actor:'sam',spaceId:'studio',zone:'America/Los_Angeles'}
const active={id:'studio',ownerProfileId:'sam',status:'active',timeZone:owner.zone}
const due=()=>new Date(String((f.rows[0]!.action_config as {due:string}).due))
const run=(now=due())=>runDueRoutines(10,()=>false,now)
const start=()=>changeRoutine(owner,'local-pulse',null,true)
const pulseCount = 'Public events starting in the next 14 days: 1.'
beforeEach(()=>{
  vi.resetAllMocks();f.rows.length=0
  f.space.mockResolvedValue(active); f.caps.mockResolvedValue({canEditProfile:true})
  f.allowed.mockResolvedValue(true); f.meter.mockResolvedValue({ok:true})
  f.recipe.mockResolvedValue({ok:true,title:'Local pulse',lines:[pulseCount,'Check the public calendar before sharing a roundup.','A workshop · /events/workshop']})
})
describe('owner review routines',()=>{
  it('keeps Monday morning across daylight saving time',()=>{
    expect(nextRoutine('local-pulse',owner.zone,new Date('2026-03-02T16:00:00Z'))).toBe('2026-03-09T15:00:00.000Z')
    expect(nextRoutine('today',owner.zone,new Date('2026-10-30T16:00:00Z'))).toBe('2026-11-02T17:00:00.000Z')
    expect(nextRoutine('site-improvement','Asia/Kathmandu',new Date('2026-12-25T06:14:59Z'))).toBe('2026-12-25T06:15:00.000Z')
    expect(isRoutineId('constructor')).toBe(false)
    expect(isRoutineId('email-queue')).toBe(false)
  })
  it('rejects staff, other owners and disabled entitlements',async()=>{
    expect(await authorizeRoutineOwner('studio',null)).toBeNull()
    expect(await authorizeRoutineOwner('studio','staff')).toBeNull()
    f.allowed.mockResolvedValue(false)
    expect(await start()).toHaveProperty('error')
    expect(f.rows).toHaveLength(0)
  })
  it('checks plan and rejects simultaneous duplicate creates',async()=>{
    f.meter.mockResolvedValueOnce({ok:false,error:'No room'})
    expect(await start()).toEqual({error:'No room'})
    const results=await Promise.all([start(),start()])
    expect(results.filter(x=>'ok' in x)).toHaveLength(1)
    expect(f.rows).toHaveLength(1)
    expect(await loadRoutines({...owner,actor:'other'})).toHaveLength(0)
    expect(await loadRoutines({...owner,spaceId:'other'})).toHaveLength(0)
  })
  it('claims the same due window once and advances it before reading',async()=>{
    await start();const now=due()
    await run(new Date(now.getTime()-1))
    expect(f.recipe).not.toHaveBeenCalled()
    await Promise.all([run(now),run(now)])
    expect(f.recipe).toHaveBeenCalledTimes(1)
    const [r]=await loadRoutines(owner)
    expect(r?.report?.lines).toEqual([pulseCount,'Preview this flow again for current dates and links.'])
    expect(JSON.stringify(f.rows)).not.toContain('workshop')
    expect(due().getTime()).toBeGreaterThan(now.getTime())
  })
  it('ignores other automations and respects stop and stale actions',async()=>{
    await start()
    const [first]=await loadRoutines(owner)
    f.rows.push({...f.rows[0],id:'email',action_type:'email_audience',trigger_event:'contact.created'})
    await run()
    expect(await changeRoutine(owner,'local-pulse',first!.revision,false)).toHaveProperty('error')
    await pauseRoutines(owner)
    expect(f.rows[1]?.enabled).toBe(true)
    expect(f.rows[0]?.enabled).toBe(false)
    await run();expect(f.recipe).toHaveBeenCalledTimes(1)
  })
  it('does not deliver after permission changes or a pause while reading',async()=>{
    await start()
    f.recipe.mockImplementationOnce(async()=>{await pauseRoutines(owner);return {ok:true,title:'old',lines:[]}})
    expect((await run()).missed).toBe(1)
    expect((await loadRoutines(owner))[0]?.report).toBeNull()
    const [r]=await loadRoutines(owner)
    await changeRoutine(owner,'local-pulse',r!.revision,true)
    f.recipe.mockImplementationOnce(async()=>{f.space.mockResolvedValue(null);return {ok:true,title:'old',lines:[]}})
    expect((await run()).paused).toBe(1)
    expect(await loadRoutines(owner)).toEqual([])
    expect(f.rows[0].action_config).toMatchObject({report:null})
  })
  it('stops at the clock and pauses on a changed time zone',async()=>{
    await start()
    await runDueRoutines(1,()=>true,due())
    f.space.mockResolvedValue({...active,timeZone:'UTC'})
    expect((await run()).paused).toBe(1)
    expect(f.recipe).not.toHaveBeenCalled()
  })
  it('keeps an old result identified on failure',async()=>{
    await start();await run();f.recipe.mockRejectedValue(new Error('offline'))
    expect((await run()).errors).toBe(1)
    const [last]=await loadRoutines(owner)
    expect(last?.issue).toMatch(/No new/)
    expect(last?.report?.title).toBe('Local pulse')
    expect(last?.report?.lines[0]).toBe(pulseCount)
  })
  it('rechecks ownership for pause-all and readback after a transfer', async () => {
    await start()
    f.space.mockResolvedValue({ ...active, ownerProfileId: 'new-owner' })
    expect(await pauseRoutines(owner)).toBe(false)
    expect(f.rows[0].enabled).toBe(true)
    expect(await loadRoutines(owner)).toEqual([])
    expect((await run()).paused).toBe(1)
    expect(f.recipe).not.toHaveBeenCalled()
  })
  it('hides saved event details in pre-existing reviews too', async () => {
    await start()
    const old = f.rows[0].action_config as Record<string, unknown>
    old.report = { title: 'Local pulse', at: '2026-01-01T00:00:00Z', lines: [pulseCount, 'A workshop · /events/workshop'] }
    const history = await loadRoutines(owner)
    expect(history[0].report?.lines[0]).toBe(pulseCount)
    expect(JSON.stringify(history)).not.toContain('workshop')
  })
  it('does not create a schedule from a pause or re-enable an active review', async () => {
    expect(await changeRoutine(owner, 'local-pulse', null, false)).toHaveProperty('error')
    expect(f.rows).toHaveLength(0)
    expect(await start()).toEqual({ ok: true })
    const [saved] = await loadRoutines(owner)
    expect(await changeRoutine(owner, 'local-pulse', saved!.revision, true)).toHaveProperty('error')
    f.meter.mockClear()
    expect(await changeRoutine(owner, 'local-pulse', saved!.revision, false)).toEqual({ ok: true })
    expect(f.rows[0].enabled).toBe(false)
    expect(f.meter).not.toHaveBeenCalled()
  })
  it('rolls back the activation if the final allowance lookup goes offline', async () => {
    f.meter.mockResolvedValueOnce({ ok: true }).mockRejectedValueOnce(new Error('offline'))
    expect(await start()).toHaveProperty('error')
    expect(f.rows[0].enabled).toBe(false)
  })
  it('pauses an activation when another review takes the last slot', async () => {
    f.meter.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: 'At capacity' })
    expect(await start()).toEqual({ error: 'At capacity' })
    expect(f.meter).toHaveBeenLastCalledWith(owner.spaceId, { excludeReviewId: f.rows[0].id })
    expect(f.rows[0].enabled).toBe(false)
    expect((await run()).prepared).toBe(0)
  })
  it('does not start in a stale time zone or continue after plan access is lost', async () => {
    f.space.mockResolvedValueOnce({ ...active, timeZone: 'UTC' })
    expect(await start()).toHaveProperty('error')
    expect(f.rows.length).toBe(0)
    f.allowed.mockResolvedValueOnce(true).mockResolvedValueOnce(false)
    expect(await start()).toHaveProperty('error')
    expect(f.rows[0].enabled).toBe(false)
  })
  it('pauses the new activation when the owner recheck goes offline', async () => {
    f.space.mockResolvedValueOnce(active).mockRejectedValueOnce(new Error('offline'))
    expect(await start()).toHaveProperty('error')
    expect(f.rows[0].enabled).toBe(false)
  })
  it('pauses a malformed queue head and continues with valid work', async () => {
    await start()
    const now = due()
    f.rows.unshift({ ...f.rows[0], id: 'broken', action_config: { due: '0000' } })
    expect(await run(now)).toMatchObject({ paused: 1, errors: 1, prepared: 1 })
    expect(f.rows[0].enabled).toBe(false)
    expect(f.recipe).toHaveBeenCalledTimes(1)
  })
})
