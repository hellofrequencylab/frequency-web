import { expect,it,vi } from 'vitest'
import { scanTrend } from './scan-trend'
it('compares adjacent equal windows above the detailed row cap',async()=>{
 const read=vi.fn().mockResolvedValueOnce(30000).mockResolvedValueOnce(41000)
 expect(await scanTrend('2026-12-01','2026-12-08',read)).toMatchObject({delta:11000})
 expect(read.mock.calls).toEqual([['2026-11-24T00:00:00.000Z','2026-12-01'],['2026-12-01','2026-12-08']])
})
it('keeps genuine zero separate from unavailable',async()=>{
 expect(await scanTrend('2026-12-01','2026-12-08',async()=>0)).toMatchObject({delta:0})
 expect(await scanTrend('2026-12-01','2026-12-08',async()=>null)).toBeNull()
 expect(await scanTrend('2026-12-01','2026-12-08',async()=>{throw Error()})).toBeNull()
})
