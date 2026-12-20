import { beforeEach, expect, it, vi } from 'vitest'
const m=vi.hoisted(()=>({rpc:vi.fn(),error:vi.fn()}))
vi.mock('@/lib/platform-flags',()=>({aiEnabledFlag:async()=>true,listFlagEvents:async()=>[]}))
vi.mock('@/lib/ai/client',()=>({aiEnabled:()=>true}))
vi.mock('@/lib/log',()=>({log:{error:m.error}}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({rpc:m.rpc,from:()=>({select:async()=>({count:10})})})}))
import {getAiControlsData} from './load-ai'
beforeEach(()=>vi.resetAllMocks())
it('unavailable accounting is not displayed as zero spending',async()=>{
 m.rpc.mockResolvedValue({data:null,error:{message:'offline'}})
 const result=await getAiControlsData();expect(result.accountingAvailable).toBe(false);expect(result.totalSpend).toBeNull();expect(result.rows).toEqual([]);expect(m.error).toHaveBeenCalled()
})
it('operator snapshot separates actual usage, reserved work and uncertain spend',async()=>{
 m.rpc.mockResolvedValue({data:[{feature:'vera-chat',spent:'1.2',reserved:'0.3',uncertain:'0.4',pending_ids:['attempt']}],error:null})
 const result=await getAiControlsData();expect(result.accountingAvailable).toBe(true);expect(result.totalSpend).toBe(1.2);expect(result.rows.find(r=>r.feature==='vera-chat')).toMatchObject({spent:1.2,reserved:0.3,uncertain:0.4,pendingIds:['attempt']})
})
it('token split rows ride beside spend when the cache-split RPC answers (PROG-E8 4b)',async()=>{
 m.rpc.mockImplementation(async(name:string)=>name==='ai_tokens_today'
  ?{data:[{feature:'vera-chat',prompt_tokens:'5000',output_tokens:'300',cache_read_tokens:'3600',cache_creation_tokens:'0',split_rows:'2',unsplit_rows:'1'}],error:null}
  :{data:[{feature:'vera-chat',spent:'1.2',reserved:'0',uncertain:'0',pending_ids:null}],error:null})
 const row=(await getAiControlsData()).rows.find(r=>r.feature==='vera-chat')
 expect(row?.tokens).toEqual({promptTokens:5000,outputTokens:300,cacheReadTokens:3600,cacheCreationTokens:0,splitRows:2,unsplitRows:1})
})
it('a missing cache-split RPC (migration unapplied) leaves spend intact and tokens null',async()=>{
 m.rpc.mockImplementation(async(name:string)=>name==='ai_tokens_today'
  ?{data:null,error:{code:'PGRST202',message:'Could not find the function'}}
  :{data:[{feature:'vera-chat',spent:'1.2',reserved:'0',uncertain:'0',pending_ids:null}],error:null})
 const result=await getAiControlsData()
 expect(result.accountingAvailable).toBe(true);expect(result.totalSpend).toBe(1.2)
 expect(result.rows.every(r=>r.tokens===null)).toBe(true);expect(m.error).toHaveBeenCalledWith('ai.accounting.token_split_read_failed')
})
it('non-finite accounting values are unavailable rather than healthy',async()=>{
 m.rpc.mockResolvedValue({data:[{feature:'vera-chat',spent:'NaN',reserved:0,uncertain:0}],error:null})
 expect((await getAiControlsData()).accountingAvailable).toBe(false)
})

it.each([null, '', ' ', false, [], {}, -1])('does not coerce invalid spending to zero (%j)', async (spent) => {
  m.rpc.mockResolvedValue({ data: [{ feature: 'vera-chat', spent, reserved: 0, uncertain: 0 }], error: null })
  expect((await getAiControlsData()).totalSpend).toBeNull()
})

it.each([null, '', false, 0.25, '501', Number.MAX_SAFE_INTEGER + 1])('suppresses broken cache splits while retaining spend (%j)', async (read) => {
  m.rpc.mockImplementation(async (name: string) => name === 'ai_tokens_today'
    ? { data: [{ feature: 'vera-chat', prompt_tokens: 500, output_tokens: 30, cache_read_tokens: read, cache_creation_tokens: 0, split_rows: 1, unsplit_rows: 0 }], error: null }
    : { data: [{ feature: 'vera-chat', spent: '1.20', reserved: 0, uncertain: 0 }], error: null })
  const data = await getAiControlsData()
  expect(data.totalSpend).toBe(1.2)
  expect(data.rows.find(row => row.feature === 'vera-chat')?.tokens).toBeNull()
})
