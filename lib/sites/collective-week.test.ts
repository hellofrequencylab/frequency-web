import { describe, expect, it } from 'vitest'
import { businessHours, practicePrice, practitioners, publishedWeek, startsForPractice, validWeek } from './collective-week'

const hours = businessHours()
const rooms = [{ name:'Office', times:Array.from({length:17},(_,i)=>540+i*30) }]
describe('Public practitioner schedules',()=>{
  it('keeps each existing portrait with its own listing, including similar first names',()=>{
    const listings = [{name:'Ana Lee',photo:'/ana.jpg'}, {name:'Ana Lam',photo:'/lam.jpg'}]
    expect(practitioners(listings).map(p=>[p.name,p.photo])).toEqual([['Ana Lee','/ana.jpg'],['Ana Lam','/lam.jpg']])
    expect(practitioners([...listings,{name:' ANA LEE '}]).map(p=>p.name)).toEqual(['Ana Lam'])
    expect(practitioners([{name:'One',photo:'javascript:void(0)'}])[0].photo).toBe('')
  })
  it('inherits Monday through Saturday hours only for an unset week',()=>{
    expect(publishedWeek(undefined)).toEqual([null,...Array(6).fill([540,1080])])
    expect(publishedWeek(Array(7).fill(null))).toEqual(Array(7).fill(null))
    expect(validWeek([[540,1080],...hours.slice(1)])).toBe(false)
    expect(validWeek([null,[480,1140],...hours.slice(2)])).toBe(false)
    expect(validWeek([null,[1020,1020],...hours.slice(2)])).toBe(false)
    expect(publishedWeek('bad')).toEqual(Array(7).fill(null))
  })
  it('checks the whole visit, closing time and the current instant',()=>{
    expect(startsForPractice(hours,0,60,0,0,[],rooms).starts).toEqual([])
    expect(startsForPractice(hours,6,60,0,0,[],rooms).starts).toEqual(rooms[0].times)
    expect(startsForPractice(hours,6,90,0,540*60000,[],rooms).starts).toEqual(rooms[0].times.slice(1,-1))
    expect(startsForPractice(hours,6,30,0,0,[],rooms).starts.at(-1)).toBe(1050)
  })
  it('removes calendar conflicts and adjacent overlaps but retains the boundaries',()=>{
    const busy=[{startMs:600*60000,endMs:660*60000}]
    expect(startsForPractice(hours,1,60,0,0,busy,rooms).starts.slice(0,2)).toEqual([540,660])
    const shorter=businessHours()
    shorter[1]=[600,720]
    expect(startsForPractice(shorter,1,60,0,0,busy,rooms).starts).toEqual([660])
  })
  it('never stitches together different rooms',()=>{
    const split=[{name:'A',times:[540]},{name:'B',times:[570]}]
    expect(startsForPractice(hours,1,90,0,0,[],split).starts).toEqual([])
    expect(startsForPractice(hours,1,90,0,0,[],[...split,...rooms]).rooms[540]).toEqual(['Office'])
  })
})

it('shows only a single exact price for the service and duration',()=>{
  const row={name:'Reiki Healing',durationMinutes:40,priceCents:8400,active:true}
  expect(practicePrice([row],1,40)).toBe(8400)
  expect(practicePrice([row],1,60)).toBeNull()
  expect(practicePrice([row,row],1,40)).toBeNull()
  expect(practicePrice([{...row,priceMode:'from'}],1,40)).toBeNull()
  expect(practicePrice([{...row,active:false}],1,40)).toBeNull()
  expect(practicePrice([row],0,40)).toBeNull()
})
