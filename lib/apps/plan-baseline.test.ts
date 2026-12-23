import { expect,it } from 'vitest'
import { quote,startPlan } from './plan-preview'
import { standardLimits } from './plan-baseline'
it('separates the annual invoice and proposed mix from standard caps',()=>{
 const plan={...startPlan(),annual:true}
 const q=quote(plan)
 expect(q.invoice).toBe(990)
 expect(q.invoice/12).toBe(82.5)
 expect(q.capacity.codes).toBe(62)
 expect(standardLimits(plan)).toMatchObject({codes:25,journeys:10,circles:5})
 expect(standardLimits({...plan,price:149})).toMatchObject({codes:100,journeys:null,circles:10})
 expect(standardLimits({...plan,mode:'solo'})).toBeNull()
})
