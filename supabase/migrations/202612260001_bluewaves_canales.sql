-- CRM alerts store identifiers only. Raw inbound messages are cleared on dispatch.
begin;
create schema if not exists bw_private;
revoke all on schema bw_private from public,anon,authenticated;
create table if not exists bw_private.jobs(
  job_id bigint generated always as identity primary key,
  kind text not null check(kind in ('aviso','entrada')),
  event_key text not null unique,
  channel text not null check(channel in ('web','whatsapp','instagram','messenger','crm')),
  thread text,
  payload jsonb not null default '{}',
  created_at timestamptz not null default now(),
  available_at timestamptz not null default now(),
  state text not null default 'pending' check(state in ('pending','working','sending','accepted','review','expired')),
  attempts int not null default 0
);
create index if not exists bw_jobs_pending on bw_private.jobs(kind,available_at,job_id) where state='pending';
create table if not exists bw_private.sessions (
  thread text primary key, context jsonb not null, updated_at timestamptz not null default now()
);
revoke all on bw_private.jobs,bw_private.sessions from public,anon,authenticated;
alter table bw_private.jobs enable row level security;
alter table bw_private.sessions enable row level security;

create or replace function bw_private.lead_created() returns trigger language plpgsql
security definer set search_path='' as $$
begin
  if coalesce(new.status,'nuevo')<>'nuevo' or coalesce(new.source,'') in ('prueba','test')
    or coalesce(new.full_name,'') ~* '^(prueba([[:space:]]|$)|test([[:space:]]|$))|no contactar'
    then return new; end if;
  insert into bw_private.jobs(kind,event_key,channel)
  values('aviso','lead:'||new.id::text,case when new.source in ('web','instagram','whatsapp','messenger')
     then new.source else 'crm' end) on conflict do nothing;
  return new;
exception when others then
  raise warning 'Blue Waves: pendiente revisar la cola de avisos (%)',SQLSTATE;
  return new;
end $$;
revoke execute on function bw_private.lead_created() from public,anon,authenticated;
create or replace trigger bw_new_lead after insert on public.leads
for each row execute function bw_private.lead_created();

create or replace function public.bw_enqueue(p_events jsonb) returns void language sql
security definer set search_path='' as $$
  insert into bw_private.jobs(kind,event_key,channel,thread,payload)
    select 'entrada','meta:'||(e->>'id'),e->>'source',e->>'thread',e->'payload'
    from jsonb_array_elements(p_events) e where e->>'source' in ('whatsapp','instagram','messenger')
    on conflict do nothing;
$$;
create or replace function public.bw_take(p_kind text) returns jsonb language plpgsql
security definer set search_path='' as $$
declare j bw_private.jobs; ctx jsonb;
begin
  update bw_private.jobs set state='expired',payload='{}' where state='pending'
    and created_at < now() - interval '23 hours';
  update bw_private.jobs set state=case when state='sending' or attempts>=3 then 'review' else 'pending' end,
    payload=case when state='sending' or attempts>=3 then '{}'::jsonb else payload end
    where state in ('working','sending') and available_at<now();
  delete from bw_private.jobs where created_at < now()-interval '7 days';
  delete from bw_private.sessions where updated_at < now()-interval '24 hours';
  select a.* into j from bw_private.jobs a where a.kind=p_kind and a.state='pending' and a.available_at<=now()
    and (a.thread is null or not exists(select 1 from bw_private.jobs b where b.thread=a.thread and b.job_id<a.job_id
         and b.state in ('working','sending','pending')))
    order by a.job_id for update skip locked limit 1;
  if not found then return null; end if;
  update bw_private.jobs set state='working',available_at=now()+interval '4 minutes',attempts=attempts+1
    where job_id=j.job_id;
  if j.thread is not null then select context into ctx from bw_private.sessions where thread=j.thread and updated_at>now()-interval '30 minutes'; end if;
  return jsonb_build_object('id',j.job_id,'channel',j.channel,'created',j.created_at,'payload',j.payload,
    'context',coalesce(ctx,'{}'::jsonb),'key',j.event_key);
end $$;
create or replace function public.bw_finish(p_id bigint,p_state text,p_context jsonb default null)
returns boolean language plpgsql security definer set search_path='' as $$
declare t text;
begin
  if p_state not in ('sending','accepted','review','pending','expired') then return false; end if;
  update bw_private.jobs set state=case when p_state='pending' and attempts>=3 then 'review' else p_state end,
   payload=case when p_state='pending' and attempts<3 then payload else '{}'::jsonb end,
   available_at=now()+case when p_state='sending' then interval '4 minutes' else interval '1 minute' end
   where job_id=p_id and ((state='working' and p_state in ('sending','review','pending','expired')) or
     (state='sending' and p_state in ('accepted','review'))) returning thread into t;
  if not found then return false; end if;
  if t is not null and p_state='accepted' and p_context is not null then
    insert into bw_private.sessions(thread,context) values(t,p_context)
      on conflict(thread) do update set context=excluded.context,updated_at=now();
  end if;
  return true;
end $$;
revoke all on function public.bw_enqueue(jsonb),public.bw_take(text),public.bw_finish(bigint,text,jsonb) from public,anon,authenticated;
grant execute on function public.bw_enqueue(jsonb),public.bw_take(text),public.bw_finish(bigint,text,jsonb) to service_role;
notify pgrst,'reload schema';
commit;
