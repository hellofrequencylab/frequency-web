import {randomUUID} from 'node:crypto'
import {expect,it,vi} from 'vitest'
import {FIXTURE_ENV,openWorld} from './pg/world'

it.runIf(Boolean(process.env.PGFIX_DIR))('rechecks actual private delivery, buyer, order, tier and cutoff in the local database',async()=>{
  for(const [key,val] of Object.entries(FIXTURE_ENV)) vi.stubEnv(key,val)
  const w=await openWorld()
  try {
    vi.stubGlobal('fetch',(input:RequestInfo|URL,init?:RequestInit)=>w.network.fetch(input,init))
    const {db}=w
    const owner=await w.person('station-host'), buyer=await w.person('station-buyer')
    const space=await w.space('station',owner)
    const [recording,asset,product,sale,tier]=Array.from({length:5},()=>randomUUID())
    await db.sql(`
      insert into storage.buckets(id,public) values ('recordings-media',true) on conflict(id) do update set public=true;
      alter table storage.objects enable row level security;
      grant usage on schema storage to anon,authenticated;
      grant select on storage.objects to anon,authenticated;
      create policy fixture_permissive on storage.objects for select to anon, authenticated using (true);
      insert into storage.objects(bucket_id,name) values ('recordings-media','demo.mp3');
      create table recordings(id uuid primary key, space_id uuid, loom_asset_id uuid, price jsonb, required_entitlement text);
      create table library_assets(id uuid primary key, space_id uuid, status text, storage_bucket text, storage_path text);
      create table space_memberships(space_id uuid, member_profile_id uuid,tier_id uuid,status text,payment_status text);
      create table commerce_products(id uuid primary key, owner_kind text, owner_space_id uuid, product_kind text);
      create table commerce_order_items(order_id uuid, product_id uuid, qty int, subtotal_cents int);
      alter table commerce_orders add column buyer_profile_id uuid, add column owner_kind text, add column owner_space_id uuid,
        add column refunded_at timestamptz, add column amount_cents int, add column created_at timestamptz;
      insert into recordings values ('${recording}','${space}','${asset}','{"mode":"fixed","amountCents":500}',null);
      insert into library_assets values ('${asset}','${space}','approved','recordings-media','demo.mp3');
      insert into commerce_products values ('${product}','space','${space}','digital');
      insert into commerce_orders values ('${sale}','paid','${buyer.id}','space','${space}',null,500,now());
      insert into commerce_order_items values ('${sale}','${product}',1,500);
    `)
    await db.migration('airwaves_private_playback')
    await db.migration('airwaves_private_playback')
    const {recordingAccessDecision,accessInForce,restrictedDeliveryVerified}=await import('@/lib/airwaves/entitlement')
    const decide=(id=buyer.id,key:string|null=null)=>recordingAccessDecision({viewerProfileId:id,spaceId:space,recordingId:recording,price:{mode:'fixed',amountCents:500},requiredEntitlement:key})
    expect((await decide()).allowed).toBe(false)
    await db.sql(`insert into airwaves_access_rules(recording_id,product_id,valid_from) values ('${recording}','${product}',now()-interval '1 day')`)
    // A binding alone cannot authorize a sale while the bucket is still public.
    expect((await decide()).allowed).toBe(false)
    await db.migration('recordings_media_is_private')
    await db.migration('recordings_media_is_private')
    expect((await decide(owner.id)).allowed).toBe(false)
    const pass=await decide()
    expect(pass).toEqual({allowed:true,expiresAt:null,privatePath:'demo.mp3'})
    expect(restrictedDeliveryVerified(pass)).toBe(true)
    for(const role of ['anon','authenticated'] as const){
      await expect(db.request(role,null,`select airwaves_listener_grant('${recording}','${space}','${buyer.id}')`)).rejects.toMatchObject({code:'42501'})
      expect(await db.request(role,null,"select name from storage.objects where bucket_id='recordings-media'")).toEqual([])
    }
    for (const [block,restore] of [
      ["update storage.buckets set public=true","update storage.buckets set public=false"],
      ["update commerce_orders set refunded_at=now()","update commerce_orders set refunded_at=null"],
      ["update commerce_orders set status='refunded'","update commerce_orders set status='paid'"],
      ["update airwaves_access_rules set expires_at=now()","update airwaves_access_rules set expires_at=null"],
      ["update spaces set status='suspended'","update spaces set status='active'"],
    ]) {
      await db.sql(block)
      expect((await decide()).allowed,block).toBe(false)
      await db.sql(restore)
      expect((await decide()).allowed,restore).toBe(true)
    }
    const now=new Date()
    expect(accessInForce({allowed:true,expiresAt:now.toISOString()},now)).toBe(false)
    await db.sql(`insert into space_membership_tiers values ('${tier}','${space}');
      update recordings set required_entitlement='supporters';
      update airwaves_access_rules set tier_id='${tier}',entitlement_key='supporters';`)
    expect((await decide(buyer.id,'supporters')).allowed).toBe(false)
    await db.sql(`insert into space_memberships values ('${space}','${buyer.id}','${tier}','active','active')`)
    expect((await decide(buyer.id,'supporters')).allowed).toBe(true)
    await db.sql("update space_memberships set status='cancelled'")
    expect((await decide(buyer.id,'supporters')).allowed).toBe(false)
    expect(w.rest.errors).toEqual([])
  } finally {await w.close();vi.unstubAllGlobals();vi.unstubAllEnvs()}
},90000)
