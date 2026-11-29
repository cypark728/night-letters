-- Apply after 20261129_web_push.sql. Preserve existing device subscriptions.
begin;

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
  on conflict(endpoint) do update
    set user_id = excluded.user_id, member_id = excluded.member_id,
        p256dh = excluded.p256dh, auth = excluded.auth
    -- New anonymous sessions must prove possession of BOTH browser-held keys.
    -- Knowing another device's endpoint alone cannot transfer its subscription.
    where public.push_subscriptions.user_id = auth.uid()
      or (public.push_subscriptions.p256dh = excluded.p256dh
          and public.push_subscriptions.auth = excluded.auth)
  returning id into v_id;
  if v_id is null then raise exception 'subscription_owned_by_another_session'; end if;
  return v_id;
end;
$$;

revoke all on function public.register_push(text,text,text) from public, anon;
grant execute on function public.register_push(text,text,text) to authenticated;

commit;
