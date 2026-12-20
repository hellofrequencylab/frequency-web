import { it, expect,vi, afterEach } from 'vitest'
import { editPersonalFeed, refreshPersonalFeeds } from './practitioner-sync'
import { openCalendarSecret } from './seal'

afterEach(()=>{vi.unstubAllGlobals(); vi.unstubAllEnvs()})

it('stores only encrypted calendar addresses and time ranges, keeps the last snapshot on error', async()=>{
  vi.stubEnv('CALENDAR_SYNC_ENCRYPTION_KEY',Buffer.alloc(32,2).toString('base64'))
  const url='https://calendar.google.com/calendar/ical/demo/public/basic.ics'
  const response=vi.fn(async()=>new Response('BEGIN:VCALENDAR\r\nVERSION:2.0\r\nEND:VCALENDAR'))
  vi.stubGlobal('fetch',response)
  const save=vi.fn(), update=vi.fn()
  const db={ from:()=>({
    upsert:async(row:unknown)=>{save(row); return {error:null}},
    select:()=>({order:()=>({limit:async()=>({data:[save.mock.calls[0][0]],error:null})})}),
    update:(v:unknown)=>({eq:async()=>{update(v); return {error:null}}}),
  }) }
  expect(await editPersonalFeed(db,'space','profile','America/Los_Angeles','google',url)).toBe(true)
  const row=save.mock.calls[0][0]
  expect(JSON.stringify(row)).not.toContain(url)
  expect(openCalendarSecret({spaceId:'space',connectionId:'profile/'+row.id,provider:'google'},'tokens',row.sealed)).toEqual({url})
  expect(openCalendarSecret({spaceId:'space',connectionId:'someone-else/'+row.id,provider:'google'},'tokens',row.sealed)).toBeNull()
  response.mockRejectedValueOnce(Error('Offline'))
  await refreshPersonalFeeds(db)
  expect(update.mock.calls[0][0].failed).toBe(true)
  expect(update.mock.calls[0][0]).not.toHaveProperty('busy')
})
