-- Calls POST /api/tick every minute. The URL and secret live in Vault under these two names:
--   select vault.create_secret('https://<app>/api/tick', 'tick_url');
--   select vault.create_secret('<TICK_SECRET>', 'tick_secret');
create extension if not exists pg_cron;
create extension if not exists pg_net;

create function public.call_tick() returns void language plpgsql security definer set search_path = '' as $$
declare u text; s text;
begin
  select decrypted_secret into u from vault.decrypted_secrets where name = 'tick_url';
  select decrypted_secret into s from vault.decrypted_secrets where name = 'tick_secret';
  if u is null or s is null then return; end if;
  perform net.http_post(url := u, body := '{}'::jsonb,
    headers := jsonb_build_object('content-type', 'application/json', 'x-tick-secret', s), timeout_milliseconds := 30000);
end $$;
revoke execute on function public.call_tick() from public, anon, authenticated;

select cron.schedule('glowleaf-tick', '* * * * *', 'select public.call_tick()');
select cron.schedule('glowleaf-cron-log-cleanup', '17 3 * * *', $$delete from cron.job_run_details where end_time < now() - interval '2 days'$$);

-- Lets the server store the tick URL and secret in Vault without either passing through a SQL editor.
create function public.set_tick_target(p_url text, p_secret text) returns void language plpgsql security definer set search_path = '' as $$
declare n text; v text; i uuid;
begin
  foreach n in array array['tick_url','tick_secret'] loop
    v := case n when 'tick_url' then p_url else p_secret end;
    select id into i from vault.secrets where name = n;
    if i is null then perform vault.create_secret(v, n); else perform vault.update_secret(i, v); end if;
  end loop;
end $$;
revoke execute on function public.set_tick_target(text, text) from public, anon, authenticated;
grant execute on function public.set_tick_target(text, text) to service_role;
