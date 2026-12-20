import { it, expect } from 'vitest'
import { exportUrl, readBusy, pullCalendar } from './practitioner-feed'

it('accepts only export URLs on the intended provider', () => {
  expect(exportUrl('apple','webcal://p45-caldav.icloud.com/published/2/example')).toMatch(/^https:/)
  expect(exportUrl('outlook','https://outlook.office365.com/owa/calendar/one/two/calendar.ics')).toContain('calendar.ics')
  expect(exportUrl('google','https://calendar.google.com/calendar/ical/demo%40example.com/private-fixture/basic.ics')).toContain('basic.ics')
  for (const url of ['https://elsewhere.example/feed.ics','https://calendar.google.com.example/calendar/ical/test/public/basic.ics','http://calendar.google.com/calendar/ical/id/public/basic.ics']) {
    expect(() => exportUrl('google',url)).toThrow()
  }
})
const wrap = (s:string) => 'BEGIN:VCALENDAR\r\nVERSION:2.0\r\n'+s.replaceAll('\n','\r\n')+'\r\nEND:VCALENDAR'
const event = (s:string) => 'BEGIN:VEVENT\n'+s+'\nEND:VEVENT'
const now=Date.parse('2027-03-01T00:00:00Z')
it('drops private text and transparent/cancelled events, expands recurring events and skipped dates', () => {
 const ics=wrap([event('UID:a\nSUMMARY:Private\nDTSTART:20270302T150000Z\nDTEND:20270302T160000Z\nRRULE:FREQ=DAILY;COUNT=3\nEXDATE:20270303T150000Z'),
 event('UID:b\nDTSTART:20270303T150000Z\nDTEND:20270303T160000Z\nSTATUS:CANCELLED'),
 event('UID:c\nDTSTART:20270305T150000Z\nDTEND:20270305T160000Z\nTRANSP:TRANSPARENT')].join('\n'))
 expect(readBusy(ics,now,'America/Los_Angeles')).toEqual([
  {a:'2027-03-02T15:00:00.000Z',b:'2027-03-02T16:00:00.000Z'},
  {a:'2027-03-04T15:00:00.000Z',b:'2027-03-04T16:00:00.000Z'}])
})
it('handles an all-day DST change without manufacturing 24 hours', () => {
 expect(readBusy(wrap(event('UID:d\nDTSTART;VALUE=DATE:20270314\nDTEND;VALUE=DATE:20270315')),now,'America/Los_Angeles'))
   .toEqual([{a:'2027-03-14T08:00:00.000Z',b:'2027-03-15T07:00:00.000Z'}])
})
it('refuses incomplete responses', async () => {
 await expect(pullCalendar('apple','webcal://caldav.icloud.com/published/2/example','America/Los_Angeles',
   async () => new Response('broken'))).rejects.toThrow()
})
