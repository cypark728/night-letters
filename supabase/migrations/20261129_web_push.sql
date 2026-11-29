-- Run once against the EXISTING project. Does not reset members, codes or replies.
begin;

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.members(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  created_at timestamptz not null default now(),
  last_test_at timestamptz
);
alter table public.push_subscriptions enable row level security;
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;
drop policy if exists push_own_device on public.push_subscriptions;
create policy push_own_device on public.push_subscriptions for select to authenticated
  using (user_id = auth.uid() and member_id = public.current_member_id());

create or replace function public.register_push(p_endpoint text, p_p256dh text, p_auth text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_member uuid := public.current_member_id(); v_id uuid;
begin
  if auth.uid() is null or v_member is null then raise exception 'join_required'; end if;
  if p_endpoint is null or length(p_endpoint) > 2048 or p_endpoint !~ '^https://'
    or p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{80,120}={0,2}$'
    or p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{20,32}={0,2}$'
  then raise exception 'invalid_subscription'; end if;
  perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
  if (select count(*) from public.push_subscriptions where user_id = auth.uid()) >= 5
    and not exists(select 1 from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid())
  then raise exception 'device_limit'; end if;
  insert into public.push_subscriptions(user_id, member_id, endpoint, p256dh, auth)
  values(auth.uid(), v_member, p_endpoint, p_p256dh, p_auth)
  on conflict(endpoint) do update set member_id = excluded.member_id, p256dh = excluded.p256dh, auth = excluded.auth
    where public.push_subscriptions.user_id = auth.uid()
  returning id into v_id;
  if v_id is null then raise exception 'subscription_owned_by_another_session'; end if;
  return v_id;
end;
$$;

create or replace function public.unregister_push(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid() and endpoint = p_endpoint;
$$;
revoke all on function public.register_push(text,text,text) from public, anon;
revoke all on function public.unregister_push(text) from public, anon;
grant execute on function public.register_push(text,text,text) to authenticated;
grant execute on function public.unregister_push(text) to authenticated;

-- Private delivery ledger. Webhook callers cannot choose a title, recipient or URL.
create table if not exists public.push_jobs (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null unique references public.entries(id) on delete cascade,
  created_at timestamptz not null default now(),
  status text not null default 'pending' check(status in ('pending','processing','done')),
  locked_until timestamptz,
  sent_subscription_ids uuid[] not null default '{}',
  last_error text
);
alter table public.push_jobs enable row level security;
revoke all on public.push_jobs from anon, authenticated;

create or replace function public.queue_reply_push()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  -- INSERT only: updates and photo replacements must not notify again.
  insert into public.push_jobs(entry_id) values(new.id) on conflict(entry_id) do nothing;
  return new;
exception when others then
  raise warning 'push job could not be queued';
  return new; -- Reply saving is more important than notification delivery.
end;
$$;
revoke all on function public.queue_reply_push() from public, anon, authenticated;
drop trigger if exists entries_queue_push on public.entries;
create trigger entries_queue_push after insert on public.entries
for each row execute function public.queue_reply_push();

create or replace function public.claim_push_job(p_id uuid)
returns boolean language plpgsql security definer set search_path = '' as $$
begin
  update public.push_jobs set status='processing', locked_until=now()+interval '5 minutes', last_error=null
  where id=p_id and status <> 'done' and (locked_until is null or locked_until < now());
  return found;
end;
$$;
revoke all on function public.claim_push_job(uuid) from public, anon, authenticated;
grant execute on function public.claim_push_job(uuid) to service_role;
grant all on public.push_subscriptions, public.push_jobs to service_role;

commit;
