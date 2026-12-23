-- Two owner rulings (2026-12-22) that both need a Relay thread without a contact behind it.
--
-- 1. A question from a visitor when the Space's contact allowance is full is kept in Relay, and no contact is
--    made (intake_relay_question_without_contact, LIVE-4683).
-- 2. A Space can delete a contact who has written in. The messages stay and the person does not
--    (delete_space_contact, LIVE-4684). An opt-out stays, so the address is still never emailed.
--
-- A plain DELETE of a contact who wrote in is still refused (23514): a message may only lose its sender when it
-- is marked as having none, and only the two functions here and the inbound mail path set that mark.
--
-- Nothing here reads or changes another Space. Service role only. Additive and safe to run twice.
-- Apply before or after the code: until then a delete says it did not work, and the question is emailed only.
-- ROLLBACK: drop function public.delete_space_contact(uuid,uuid);
--           drop function public.intake_relay_question_without_contact(uuid,text,uuid,text,text,text);
--           restore public.intake_relay_inquiry from 20270401090700_relay_inquiry.sql. Keep the two wider checks:
--           rows written since would fail the old ones.

begin;

alter table public.comms_conversations drop constraint if exists comms_conversations_counterparty_present;
alter table public.comms_conversations add constraint comms_conversations_counterparty_present
  check (member_profile_id is not null or contact_id is not null or subject_id is not null
         or external_email is not null or metadata ? 'contact_deleted');

alter table public.comms_messages drop constraint if exists comms_messages_author_present;
alter table public.comms_messages add constraint comms_messages_author_present
  check (author_id is not null or author_contact_id is not null or author_kind in ('system','vera')
         or (author_kind = 'contact' and metadata ?| array['sender_unlinked','contact_deleted']));

-- The question of a visitor who has no contact row. One submission key is one thread, whichever of the two
-- intake functions gets there first: both take the same lock.
create or replace function public.intake_relay_question_without_contact(
  p_space_id uuid, p_source text, p_inquiry_id uuid, p_email text, p_name text, p_question text
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  sender text := lower(trim(p_email));
  visitor text := nullif(left(trim(coalesce(p_name,'')),120),'');
  owner_id uuid;
  known uuid;
  thread_id uuid;
begin
  if p_source is null or p_source not in ('contact_form','concierge') or p_space_id is null or p_inquiry_id is null
     or coalesce(length(trim(p_question)),0) not between 1 and 4000
     or coalesce(length(sender),0) not between 3 and 320 then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('relay-inquiry:' || p_space_id || ':' || p_inquiry_id, 0));
  select s.owner_profile_id into owner_id from public.spaces s
    where s.id = p_space_id and s.status = 'active' for share;
  if owner_id is null then return null; end if;

  select t.id into thread_id from public.comms_conversations t
    where t.space_id = p_space_id and t.contact_id is null and t.metadata->>'relay_source' = p_source
      and t.metadata->>'relay_inquiry' = p_inquiry_id::text;
  if thread_id is not null then
    -- A repeated key with a different sender or different words is refused, not swallowed.
    return (select t.id from public.comms_conversations t join public.comms_messages m on m.conversation_id = t.id
      where t.id = thread_id and t.external_email = sender and m.direction = 'inbound'
        and m.metadata->>'relay_inquiry' = p_inquiry_id::text and m.body = trim(p_question) limit 1);
  end if;

  -- Someone the Space already has keeps their own record. This function never makes one.
  select c.id into known from public.contacts c where c.space_id = p_space_id and lower(trim(c.email)) = sender limit 1;
  if known is not null then
    return public.intake_relay_inquiry(p_space_id, known, p_source, p_inquiry_id, sender, p_question);
  end if;

  insert into public.comms_conversations (
    kind, subject, channel, subject_kind, external_email, owner_profile_id, assigned_to, space_id, metadata, last_inbound_at
  ) values (
    'crm', case p_source when 'concierge' then 'Concierge question' else 'Contact form question' end,
    'email', 'contact', sender, owner_id, owner_id, p_space_id,
    jsonb_strip_nulls(jsonb_build_object('relay_source', p_source, 'relay_inquiry', p_inquiry_id, 'visitor_name', visitor)), now()
  ) returning id into thread_id;
  insert into public.comms_messages (conversation_id, author_kind, channel, body, delivery_status, metadata)
    values (thread_id, 'contact', 'in_app', trim(p_question), 'received',
      jsonb_build_object('relay_source', p_source, 'relay_inquiry', p_inquiry_id, 'sender_unlinked', true));
  insert into public.comms_assignments (conversation_id, assigned_to, reason) values (thread_id, owner_id, 'inquiry');
  return thread_id;
end;
$$;
revoke all on function public.intake_relay_question_without_contact(uuid,text,uuid,text,text,text) from public, anon, authenticated;
grant execute on function public.intake_relay_question_without_contact(uuid,text,uuid,text,text,text) to service_role;

-- As 20270401090700, plus the shared lock and the check for a thread the same submission already opened
-- without a contact (the allowance was full on the first try and had room on the second).
create or replace function public.intake_relay_inquiry(
  p_space_id uuid, p_contact_id uuid, p_source text, p_inquiry_id uuid, p_email text, p_question text
) returns uuid
language plpgsql security invoker set search_path = ''
as $$
declare
  recipient text;
  owner_id uuid;
  thread_id uuid;
begin
  if p_source is null or p_source not in ('contact_form','concierge','event','marketplace','partner')
     or p_inquiry_id is null or coalesce(length(trim(p_question)),0) not between 1 and 4000
     or coalesce(length(trim(p_email)),0) not between 3 and 320 then
    return null;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('relay-inquiry:' || p_space_id || ':' || p_inquiry_id, 0));
  select s.owner_profile_id, lower(trim(c.email))
    into owner_id, recipient
    from public.spaces s join public.contacts c on c.space_id=s.id
    where s.id=p_space_id and s.status='active' and c.id=p_contact_id
      and lower(trim(c.email))=lower(trim(p_email))
    for share of c,s;
  if owner_id is null then return null; end if;

  select t.id into thread_id from public.comms_conversations t
    join public.comms_messages m on m.conversation_id=t.id
    where t.space_id=p_space_id and t.contact_id is null and t.external_email=recipient
      and t.metadata->>'relay_source'=p_source and t.metadata->>'relay_inquiry'=p_inquiry_id::text
      and m.metadata->>'relay_inquiry'=p_inquiry_id::text and m.direction='inbound' and m.body=trim(p_question)
    limit 1;
  if thread_id is not null then return thread_id; end if;

  insert into public.comms_conversations (
    kind, subject, channel, subject_kind, subject_id, contact_id, external_email,
    owner_profile_id, assigned_to, space_id, metadata, last_inbound_at
  ) values (
    'crm', case p_source when 'concierge' then 'Concierge question' when 'contact_form' then 'Contact form question'
      when 'event' then 'Event inquiry' when 'marketplace' then 'Marketplace inquiry' else 'Partner inquiry' end,
    'email', 'contact', p_contact_id, p_contact_id, recipient, owner_id, owner_id, p_space_id,
    jsonb_build_object('relay_source',p_source,'relay_inquiry',p_inquiry_id),now()
  ) on conflict (space_id, contact_id, (metadata->>'relay_source'), (metadata->>'relay_inquiry'))
    where metadata ? 'relay_inquiry' do nothing returning id into thread_id;

  if thread_id is null then
    -- A repeated key with changed content fails instead of swallowing a new question.
    select t.id into thread_id from public.comms_conversations t
      join public.comms_messages m on m.conversation_id=t.id and m.author_contact_id=p_contact_id
      where t.space_id=p_space_id and t.contact_id=p_contact_id and t.metadata ? 'relay_inquiry'
        and t.metadata->>'relay_source'=p_source and t.metadata->>'relay_inquiry'=p_inquiry_id::text
        and t.external_email=recipient and m.metadata->>'relay_inquiry'=p_inquiry_id::text
        and m.direction='inbound' and m.body=trim(p_question);
    return thread_id;
  end if;
  insert into public.comms_messages (
    conversation_id, author_contact_id, channel, body, delivery_status, metadata
  ) values (thread_id,p_contact_id,'in_app',trim(p_question),'received',
    jsonb_build_object('relay_source',p_source,'relay_inquiry',p_inquiry_id));
  insert into public.comms_assignments (conversation_id,assigned_to,reason)
    values (thread_id,owner_id,'inquiry');
  return thread_id;
end;
$$;
revoke all on function public.intake_relay_inquiry(uuid,uuid,text,uuid,text,text) from public, anon, authenticated;
grant execute on function public.intake_relay_inquiry(uuid,uuid,text,uuid,text,text) to service_role;

-- Delete one contact of one Space and keep what they wrote, without them on it. All of it or none of it.
-- Answers: deleted, not_found, busy (a question of theirs is still on its way into Relay), in_use (a message
-- they sent sits outside this Space, which this function does not touch).
-- The caller has checked who is asking. The contact is matched by id AND Space.
create or replace function public.delete_space_contact(p_space_id uuid, p_contact_id uuid)
returns text
language plpgsql security invoker set search_path = ''
as $$
declare
  c public.contacts%rowtype;
  addr text;
  hide text[];
  word text;
  threads uuid[];
begin
  select * into c from public.contacts where id = p_contact_id and space_id = p_space_id for update;
  if not found then return 'not_found'; end if;
  addr := lower(trim(c.email));

  if exists (select 1 from public.relay_pending_inquiries where contact_id = c.id)
     or exists (select 1 from public.notification_queue q where q.kind = 'relay_concierge_assignment'
       and q.status in ('pending','processing') and q.payload->>'spaceId' = p_space_id::text
       and (q.payload->>'contactId' = c.id::text or lower(trim(q.payload->>'email')) = addr)) then
    return 'busy';
  end if;
  if exists (select 1 from public.comms_messages m join public.comms_conversations t on t.id = m.conversation_id
      where m.author_contact_id = c.id and t.space_id is distinct from p_space_id) then
    return 'in_use';
  end if;

  -- The no outlives the record that carried it.
  if c.consent_state = 'unsubscribed' and addr <> '' then
    insert into public.email_suppressions (email, reason, space_id) values (addr, 'unsubscribe', p_space_id)
      on conflict do nothing;
  end if;

  -- What is taken out of the words themselves: their address, their full name and their phone number. A single
  -- first name is left, because it is often an ordinary word.
  select array_agg(w) into hide from unnest(array[
    case when length(addr) >= 3 then addr end,
    case when trim(c.display_name) ~ '\S\s+\S' then trim(c.display_name) end,
    case when length(trim(c.meta->>'phone')) >= 7 then trim(c.meta->>'phone') end
  ]) w where w is not null;

  -- Their threads in this Space, held so a reply cannot land half way through.
  select coalesce(array_agg(t.id), '{}') into threads from (
    select v.id from public.comms_conversations v
    where v.space_id = p_space_id and (
      v.contact_id = c.id
      or (v.subject_kind = 'contact' and v.subject_id = c.id)
      or (v.contact_id is null and lower(v.external_email) = addr
          and (v.member_profile_id is null or v.member_profile_id = c.profile_id))
      or (c.profile_id is not null and v.member_profile_id = c.profile_id))
    order by v.id for update
  ) t;

  -- A reply still waiting to go out does not go.
  update public.notification_queue q set status = 'failed', payload = '{}'::jsonb, updated_at = now()
    from public.email_delivery_intents i
    where i.conversation_id = any(threads) and i.queue_job_id = q.id and q.status = 'pending';
  delete from public.email_delivery_intents where conversation_id = any(threads);

  update public.comms_messages m set
      author_id = case when m.author_kind in ('member','contact') then null else m.author_id end,
      author_contact_id = case when m.author_contact_id = c.id then null else m.author_contact_id end,
      author_kind = case when m.author_kind in ('member','contact') then 'contact' else m.author_kind end,
      -- An inbound Message-ID often carries the sender's own domain.
      external_message_id = case when m.direction = 'inbound' and m.external_message_id is not null
        then 'removed:' || md5(m.external_message_id) else m.external_message_id end,
      in_reply_to = null, references_ids = null,
      delivery_status = case when m.delivery_status = 'queued' then 'failed' else m.delivery_status end,
      metadata = (select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) from jsonb_each(m.metadata) k
          where k.key in ('attachments','relay_source','source','answer_source'))
        || jsonb_build_object('contact_deleted', true, 'attachments_checked', true)
    where m.conversation_id = any(threads);
  -- A message of theirs in somebody else's thread loses its sender and nothing else on that thread changes.
  update public.comms_messages m set author_contact_id = null, author_kind = 'contact',
      metadata = (m.metadata - 'from' - 'resend_email_id') || jsonb_build_object('contact_deleted', true)
    where m.author_contact_id = c.id;

  update public.comms_conversations v set
      contact_id = null, member_profile_id = null, subject_kind = 'contact', subject_id = null,
      external_email = null, provider_thread_id = null, context = '{}'::jsonb, ai = '{}'::jsonb,
      metadata = (select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) from jsonb_each(v.metadata) k
          where k.key in ('relay_source','source','campaign_id','broadcast_id'))
        || jsonb_build_object('contact_deleted', true),
      status = 'closed', resolved_at = coalesce(v.resolved_at, now()), updated_at = now()
    where v.id = any(threads);

  -- '***=' makes the rest of a pattern plain text, so a name or address is never read as one.
  foreach word in array coalesce(hide, '{}') loop
    update public.comms_messages m set
        body = regexp_replace(m.body, '***=' || word, '[removed]', 'gi'),
        body_html = regexp_replace(m.body_html, '***=' || word, '[removed]', 'gi')
      where m.conversation_id = any(threads);
    update public.comms_conversations v set subject = regexp_replace(v.subject, '***=' || word, '[removed]', 'gi')
      where v.id = any(threads);
  end loop;

  -- Everything else about them in this Space that no foreign key would clear.
  delete from public.contact_interactions i where i.space_id = p_space_id and (
    (i.subject_kind = 'contact' and i.subject_id = c.id)
    or (c.profile_id is not null and i.subject_kind = 'profile' and i.subject_id = c.profile_id
        and i.idempotency_key like 'conv-msg:%'));
  delete from public.item_comments where space_id = p_space_id and subject_type = 'contact' and subject_id = c.id;
  delete from public.thread_reads where subject_type = 'contact' and subject_id = c.id;
  delete from public.notifications where reference_type = 'contact' and reference_id = c.id;
  delete from public.notification_queue q where q.kind = 'relay_concierge_assignment'
    and q.payload->>'spaceId' = p_space_id::text
    and (q.payload->>'contactId' = c.id::text or lower(trim(q.payload->>'email')) = addr);

  delete from public.contacts where id = c.id and space_id = p_space_id;
  return 'deleted';
end;
$$;
revoke all on function public.delete_space_contact(uuid,uuid) from public, anon, authenticated;
grant execute on function public.delete_space_contact(uuid,uuid) to service_role;

commit;
