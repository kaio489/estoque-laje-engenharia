-- Approval initiated by the owner, challenged by a signed Alexa launch, confirmed in the authenticated panel.
alter table laje_private.alexa_link
 add column approval_expires timestamptz,
 add column pending_device text,
 add column pending_hash bytea,
 add column approval_attempts integer not null default 0;

create or replace function laje_private.alexa_owner(p_action text,p_skill text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_uid uuid := auth.uid(); v_link laje_private.alexa_link%rowtype; v_code text; v_error text;
begin
 if v_uid is null or not laje_private.is_owner() then
  raise exception 'Acesso não autorizado' using errcode='42501';
 end if;
 if p_action='configure' then
  if p_skill is null or p_skill !~ '^amzn1[.]ask[.]skill[.][0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'Skill ID inválido'; end if;
  insert into laje_private.alexa_link(user_id,skill_id) values(v_uid,p_skill)
  on conflict(user_id) do update set skill_id=excluded.skill_id, device_hash=null,linked_at=null,last_seen=null,code_hash=null,code_expires=null,attempts=0,approval_expires=null,pending_device=null,pending_hash=null,approval_attempts=0
  where laje_private.alexa_link.skill_id is distinct from excluded.skill_id;
 elsif p_action='revoke' then
  update laje_private.alexa_link set device_hash=null,linked_at=null,last_seen=null,code_hash=null,code_expires=null,attempts=0,approval_expires=null,pending_device=null,pending_hash=null,approval_attempts=0 where user_id=v_uid;
 elsif p_action='start_approval' then
  update laje_private.alexa_link set approval_expires=now()+interval '10 minutes',pending_device=null,pending_hash=null,approval_attempts=0,code_hash=null,code_expires=null,attempts=0 where user_id=v_uid;
  if not found then raise exception 'Configure primeiro o Skill ID'; end if;
 elsif p_action='approve' then
  select * into v_link from laje_private.alexa_link where user_id=v_uid for update;
  if not found or v_link.approval_expires is null or v_link.approval_expires<=now() or v_link.pending_hash is null or v_link.pending_device is null or v_link.approval_attempts>=5 then
   v_error:='Abra a Skill no dispositivo depois de iniciar o pareamento.';
  elsif p_skill is null or p_skill !~ '^[0-9]{6}$' or v_link.pending_hash<>pg_catalog.sha256(pg_catalog.convert_to(v_uid::text||':'||v_link.pending_device||':'||p_skill,'UTF8')) then
   update laje_private.alexa_link set approval_attempts=approval_attempts+1 where user_id=v_uid;
   v_error:='Número incorreto. Confira o número falado pela Alexa.';
  else
   update laje_private.alexa_link set device_hash=v_link.pending_device,linked_at=now(),last_seen=now(),approval_expires=null,pending_device=null,pending_hash=null,approval_attempts=0,code_hash=null,code_expires=null,attempts=0 where user_id=v_uid;
  end if;
 elsif p_action='code' then
  -- Cryptographically random UUID; eight decimal digits, usable once, five guesses, ten minutes.
  v_code := (10000000 + (('x'||substr(replace(pg_catalog.gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint % 90000000))::text;
  update laje_private.alexa_link set code_hash=pg_catalog.sha256(pg_catalog.convert_to(v_uid::text||':'||v_code,'UTF8')),code_expires=now()+interval '10 minutes',attempts=0,approval_expires=null,pending_device=null,pending_hash=null,approval_attempts=0 where user_id=v_uid;
  if not found then raise exception 'Configure primeiro o Skill ID'; end if;
 elsif p_action<>'status' then raise exception 'Ação inválida';
 end if;
 select * into v_link from laje_private.alexa_link where user_id=v_uid;
 return pg_catalog.jsonb_build_object('configured',v_link.skill_id is not null,'skillId',v_link.skill_id,'linked',v_link.device_hash is not null,'linkedAt',v_link.linked_at,'lastSeen',v_link.last_seen,'code',v_code,'codeExpires',v_link.code_expires,'approvalExpires',v_link.approval_expires,'approvalPending',v_link.pending_hash is not null and v_link.approval_expires>now() and v_link.approval_attempts<5,'approvalError',v_error);
end $$;
create or replace function laje_private.alexa_machine(p_skill text,p_device text,p_action text,p_code text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare v_link laje_private.alexa_link%rowtype; v_payload jsonb; v_challenge text;
begin
 if p_device is null or p_device !~ '^[0-9a-f]{64}$' then return '{"state":"denied"}'::jsonb; end if;
 select l.* into v_link from laje_private.alexa_link l
 join auth.users u on u.id=l.user_id
 join laje_private.allowed_owner a on lower(u.email)=a.email
 where l.skill_id=p_skill and u.email_confirmed_at is not null and u.deleted_at is null and (u.banned_until is null or u.banned_until<now())
 for update of l;
 if not found then return '{"state":"not_configured"}'::jsonb; end if;
 if p_action='pair' then
  if v_link.code_hash is null or v_link.code_expires<=now() or v_link.attempts>=5 then return '{"state":"expired"}'::jsonb; end if;
  if p_code is null or p_code !~ '^[0-9]{8}$' or v_link.code_hash<>pg_catalog.sha256(pg_catalog.convert_to(v_link.user_id::text||':'||p_code,'UTF8')) then
   update laje_private.alexa_link set attempts=attempts+1 where user_id=v_link.user_id;
   return '{"state":"bad_code"}'::jsonb;
  end if;
  update laje_private.alexa_link set device_hash=p_device,linked_at=now(),last_seen=now(),code_hash=null,code_expires=null,attempts=0,approval_expires=null,pending_device=null,pending_hash=null,approval_attempts=0 where user_id=v_link.user_id;
  return '{"state":"linked"}'::jsonb;
 end if;
 if p_action='launch' and v_link.device_hash is distinct from p_device and v_link.approval_expires>now() and v_link.approval_attempts<5 then
  -- A signed launch can only request approval. The authenticated owner must enter the spoken challenge.
  v_challenge:=(100000+(('x'||substr(replace(pg_catalog.gen_random_uuid()::text,'-',''),1,8))::bit(32)::bigint % 900000))::text;
  update laje_private.alexa_link set pending_device=p_device,pending_hash=pg_catalog.sha256(pg_catalog.convert_to(v_link.user_id::text||':'||p_device||':'||v_challenge,'UTF8')) where user_id=v_link.user_id;
  return pg_catalog.jsonb_build_object('state','approval_required','challenge',v_challenge);
 end if;
 if v_link.device_hash is distinct from p_device then return '{"state":"unlinked"}'::jsonb; end if;
 if p_action not in ('status','data','launch') then return '{"state":"denied"}'::jsonb; end if;
 update laje_private.alexa_link set last_seen=now() where user_id=v_link.user_id;
 if p_action in ('status','launch') then return '{"state":"linked"}'::jsonb; end if;
 select payload into v_payload from public.laje_workspace where user_id=v_link.user_id;
 -- No photographs, attachments, notes, contacts or account data passed to the voice service.
 return pg_catalog.jsonb_build_object('state','linked','data',pg_catalog.jsonb_build_object(
  'items',coalesce((select jsonb_agg(jsonb_build_object('id',x->'id','name',x->'name','code',x->'code','qty',x->'qty','minimum',x->'minimum','unit',x->'unit')) from jsonb_array_elements(coalesce(v_payload->'items','[]'::jsonb)) x),'[]'::jsonb),
  'loans',coalesce((select jsonb_agg(jsonb_build_object('item',x->'item','due',x->'due','returned',x->'returned')) from jsonb_array_elements(coalesce(v_payload->'loans','[]'::jsonb)) x),'[]'::jsonb),
  'rentals',coalesce((select jsonb_agg(jsonb_build_object('name',x->'name','start',x->'start','mode',x->'mode','due',x->'due','returned',x->'returned')) from jsonb_array_elements(coalesce(v_payload->'rentals','[]'::jsonb)) x),'[]'::jsonb),
  'events',coalesce((select jsonb_agg(jsonb_build_object('title',x->'title','date',x->'date','time',x->'time','done',x->'done')) from jsonb_array_elements(coalesce(v_payload->'events','[]'::jsonb)) x),'[]'::jsonb),
  'noticeDays',coalesce(v_payload->'settings'->'noticeDays','5'::jsonb)
 ));
end $$;
