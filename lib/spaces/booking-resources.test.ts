import { it,expect } from 'vitest'
import { availableResources, validResourceHost } from './booking-resources'
const slots=[{ startsAt:'2027-03-01T08:00:00Z',slotMinutes:60,host:'ana' },{ startsAt:'2027-03-01T08:00:00Z',slotMinutes:60,host:'ben' }]
it('never pairs one person with another person’s compatible room',async()=>{
 const result=await availableResources({rpc:async()=>({data:[{idx:1,id:'B',name:'Office'}]})},'s','svc',slots,[])
 expect(result).toEqual([{...slots[1],rooms:[{id:'B',name:'Office'}]}])
})
it('fails closed when scheduling is incomplete',async()=>{
 await expect(availableResources({rpc:async()=>({error:true})},'s','svc',slots,[])).rejects.toThrow()
 expect(validResourceHost(null)).toBe(false)
 expect(validResourceHost({mode:'turns',hostIds:['ana']},'ben')).toBe(false)
 expect(validResourceHost({mode:'together',hostIds:['ana','ben']},'ana')).toBe(false)
})
