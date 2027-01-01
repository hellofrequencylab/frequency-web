import {beforeEach,expect,it,vi} from 'vitest'
import {eraseExternalCopies, type ErasureAdmin} from '@/lib/account-erasure'
import {memberDesigns} from './member-designs'
const alice = '11111111-1111-4111-8111-111111111111'
const bob = '22222222-2222-4222-8222-222222222222'
const state = vi.hoisted(()=>({files:new Map<string,Blob>(),user:'',public:false}))
vi.mock('@/lib/auth',()=>({getCachedUser:async()=>state.user ? {id:state.user}:null,getMyProfileId:async()=>state.user}))
vi.mock('@/lib/supabase/admin',()=>({createAdminClient:()=>({storage:{
  getBucket:async()=>({data:{public:state.public}}),
  from:()=>({
    list:async(path:string)=>({data:[...state.files.keys()].filter(key=>key.startsWith(path+'/')).map(key=>({name:key.split('/').pop()}))}),
    download:async(path:string)=>({data:state.files.get(path)}),
    upload:async(path:string,value:Blob)=>{if(state.files.has(path))return {error:true};state.files.set(path,value);return {error:null}},
    remove:async(paths:string[])=>({data:paths.filter(key=>state.files.delete(key))}),
  })
}})}))
const design = {kind:'frequency-static-qr',version:1,width:1024,href:'https://example.org/summer'} as const
beforeEach(()=>{state.user=alice;state.files.clear();state.public=false})
it('persists an editable copy and handles a retry without a duplicate',async()=>{
  await memberDesigns(alice,{type:'save',design})
  const result = await memberDesigns(alice,{type:'save',design})
  expect(result).toMatchObject({ok:true,items:[{design}]})
  expect(state.files.size).toBe(1)
  expect(await memberDesigns(alice,{type:'list'})).toEqual(result)
})
it('rejects a stale session and cannot read or remove a different account’s design',async()=>{
  const result = await memberDesigns(alice,{type:'save',design})
  if (!result.ok) throw Error('fixture unavailable')
  const id = result.items[0].id
  state.user=bob
  expect((await memberDesigns(alice,{type:'remove',id})).ok).toBe(false)
  expect((await memberDesigns(bob,{type:'remove',id})).ok).toBe(false)
  expect(await memberDesigns(bob,{type:'list'})).toEqual({ok:true,items:[]})
  expect(state.files.size).toBe(1)
  state.user=alice
  expect(await memberDesigns(alice,{type:'remove',id})).toEqual({ok:true,items:[]})
  expect(state.files.size).toBe(0)
})
it('refuses invalid designs, unsigned writes and a public bucket',async()=>{
  expect((await memberDesigns(alice,{type:'save',design:{...design,href:'data:invalid'}})).ok).toBe(false)
  state.public=true
  expect((await memberDesigns(alice,{type:'save',design})).ok).toBe(false)
  state.user=''
  state.public=false
  expect((await memberDesigns(alice,{type:'save',design})).ok).toBe(false)
  expect(state.files.size).toBe(0)
})
it('erases only the selected owner’s QR copies when their account is removed', async()=>{
  await memberDesigns(alice,{type:'save',design})
  state.user=bob
  await memberDesigns(bob,{type:'save',design})
  expect(state.files.size).toBe(2)
  expect((await memberDesigns(alice,{type:'check'})).ok).toBe(false)
  const admin = {
    storage:{from:()=>({
      list:async(prefix:string)=>({data:[...state.files.keys()].filter(k=>k.startsWith(prefix+'/')).map(k=>({id:'file',name:k.slice(prefix.length+1)})),error:null}),
      remove:async(paths:string[])=>{paths.forEach(k=>state.files.delete(k));return {error:null}},
    })},
    from:()=>({update:()=>({eq:async()=>({error:null})})}),
  } as unknown as ErasureAdmin
  const result=await eraseExternalCopies({profileId:alice,authUserId:alice,stripeCustomerId:null},{admin,stripe:null})
  expect(result.failures).toEqual([])
  expect(state.files.size).toBe(1)
  expect([...state.files.keys()][0]).toContain('qr-studio/'+bob+'/')
})
