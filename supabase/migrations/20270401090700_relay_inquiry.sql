-- A contact id, source and stable submission id identify an inquiry. Email is checked
-- against the same tenant's contact, never used to adopt another person's thread.
-- Roll back callers before dropping this trigger, the functions and the index.
create unique index if not exists comms_relay_inquiry_unique
  on public.comms_conversations(space_id, contact_id, (metadata->>'relay_source'), (metadata->>'relay_inquiry'))
  where metadata ? 'relay_inquiry';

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
  select s.owner_profile_id, lower(trim(c.email))
    into owner_id, recipient
    from public.spaces s join public.contacts c on c.space_id=s.id
    where s.id=p_space_id and s.status='active' and c.id=p_contact_id
      and lower(trim(c.email))=lower(trim(p_email))
    for share of c,s;
  if owner_id is null then return null; end if;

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

-- Only a human reply marked sent by Relay closes the inquiry. A queued batch,
-- note or AI suggestion cannot resolve it. An older batch may not close a newer question.
create or replace function public.relay_reply_lifecycle()
returns trigger language plpgsql security invoker set search_path = ''
as $$
begin
  if new.is_internal then return new; end if;
  if new.direction='outbound' and new.author_kind in ('staff','leader') and new.author_id is not null then
    if new.delivery_status in ('sent','delivered') then
      update public.comms_conversations set status='resolved', resolved_at=now(),
        first_response_at=coalesce(first_response_at, now()), updated_at=now()
        where id=new.conversation_id and metadata ? 'relay_inquiry' and status in ('open','in_progress','waiting')
          and (last_inbound_at is null or last_inbound_at <= new.occurred_at);
    elsif new.delivery_status in ('failed','bounced') then
      update public.comms_conversations set status='open', resolved_at=null, updated_at=now()
        where id=new.conversation_id and metadata ? 'relay_inquiry' and status in ('waiting','resolved')
          and not exists(select 1 from public.comms_messages newer
            where newer.conversation_id=new.conversation_id and newer.direction='outbound'
              and not newer.is_internal and newer.author_kind in ('staff','leader')
              and newer.delivery_status in ('sent','delivered') and newer.occurred_at>new.occurred_at);
    end if;
  end if;
  return new;
end;
$$;
revoke all on function public.relay_reply_lifecycle() from public, anon, authenticated;
grant execute on function public.relay_reply_lifecycle() to service_role;
drop trigger if exists relay_reply_lifecycle on public.comms_messages;
create trigger relay_reply_lifecycle after insert or update of delivery_status on public.comms_messages
  for each row when (new.direction='outbound' and not new.is_internal)
  execute function public.relay_reply_lifecycle();
