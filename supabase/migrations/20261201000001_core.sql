-- Glowleaf creator outreach: tables and the atomic functions the server calls.
-- Every function takes the clock as an argument so tests can drive time.

create table campaigns (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  file_name text,
  status text not null check (status in ('active','settled','rejected')),
  demo boolean not null default false,
  timers jsonb not null default '{}',
  errors jsonb,
  created_at timestamptz not null,
  hard_close_at timestamptz,
  settled_at timestamptz
);
create index on campaigns (created_at desc);

create table creators (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns on delete cascade,
  creator_id text not null,
  name text not null,
  email text not null,
  niche text,
  standard_fee integer not null check (standard_fee > 0),
  max_fee integer not null,
  check (max_fee >= standard_fee),
  unique (campaign_id, creator_id)
);
create index on creators (email);

create table invitations (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references campaigns on delete cascade,
  creator_row uuid not null references creators on delete cascade,
  invite_id text not null,
  position integer not null,
  campaign_name text not null,
  deliverables text not null,
  post_deadline date not null,
  manager_email text not null,
  state text not null default 'queued' check (state in
    ('queued','invited','reminded','clarifying','countered','confirmed','declined','no_response','escalated')),
  offered_fee integer not null,
  agreed_fee integer,
  counter_made boolean not null default false,
  clarified boolean not null default false,
  version integer not null default 0,
  next_action_at timestamptz,
  closed_at timestamptz,
  note text,
  last_event text,
  updated_at timestamptz not null,
  unique (campaign_id, invite_id)
);
create index on invitations (state, next_action_at);

create table outbound_emails (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity,
  campaign_id uuid not null references campaigns on delete cascade,
  invitation_id uuid references invitations on delete cascade,
  kind text not null,
  audience text not null check (audience in ('creator','manager')),
  to_email text not null,
  subject text not null,
  body_text text not null,
  body_html text not null,
  message_id text not null unique,
  in_reply_to text,
  refs text,
  fee integer,
  status text not null default 'queued' check (status in ('queued','sending','sent','failed','cancelled')),
  attempts integer not null default 0,
  next_try_at timestamptz,
  locked_at timestamptz,
  sent_at timestamptz,
  error text,
  created_at timestamptz not null
);
create unique index outbound_once_per_invitation on outbound_emails (invitation_id, kind) where invitation_id is not null;
create unique index outbound_once_per_campaign on outbound_emails (campaign_id, kind, to_email) where invitation_id is null;
create index on outbound_emails (status, next_try_at);

create table inbound_emails (
  id uuid primary key default gen_random_uuid(),
  message_id text not null unique,
  campaign_id uuid references campaigns on delete cascade,
  invitation_id uuid references invitations on delete cascade,
  from_email text not null,
  subject text not null default '',
  body_raw text not null default '',
  body_text text not null default '',
  kind text not null default 'reply',
  simulated boolean not null default false,
  received_at timestamptz not null,
  status text not null default 'received' check (status in ('received','pending_ai','processed','ignored','late','unmatched')),
  reason text,
  attempts integer not null default 0,
  locked_until timestamptz
);
create index on inbound_emails (status, received_at);
create index on inbound_emails (invitation_id);

create table classifications (
  inbound_id uuid primary key references inbound_emails on delete cascade,
  source text not null,
  reading jsonb not null,
  rule text not null,
  created_at timestamptz not null
);

create table events (
  id bigint generated always as identity primary key,
  campaign_id uuid references campaigns on delete cascade,
  invitation_id uuid references invitations on delete cascade,
  type text not null,
  text text not null,
  at timestamptz not null
);
create index on events (campaign_id, id);

create table do_not_email (email text primary key, reason text, created_at timestamptz not null);
create table rate_limits (key text primary key, window_start timestamptz not null, count integer not null);
create table app_state (key text primary key, value jsonb not null default '{}', until timestamptz);

alter table campaigns enable row level security;
alter table creators enable row level security;
alter table invitations enable row level security;
alter table outbound_emails enable row level security;
alter table inbound_emails enable row level security;
alter table classifications enable row level security;
alter table events enable row level security;
alter table do_not_email enable row level security;
alter table rate_limits enable row level security;
alter table app_state enable row level security;

-- helpers ---------------------------------------------------------------
create function is_terminal(s text) returns boolean language sql immutable as
$$ select s in ('confirmed','declined','no_response','escalated') $$;

create function inv_json(i invitations) returns jsonb language sql stable as $$
  select to_jsonb(i) || jsonb_build_object(
    'creator_id', c.creator_id, 'creator_name', c.name, 'creator_email', c.email, 'niche', c.niche,
    'standard_fee', c.standard_fee, 'max_fee', c.max_fee,
    'demo', k.demo, 'timers', k.timers, 'hard_close_at', k.hard_close_at,
    'thread_ids', coalesce((select jsonb_agg(o.message_id order by o.seq) from outbound_emails o
        where o.invitation_id = i.id and o.audience = 'creator' and o.status in ('sent','sending')), '[]'::jsonb))
  from creators c, campaigns k where c.id = i.creator_row and k.id = i.campaign_id
$$;

create function put_email(e jsonb, p_campaign uuid, p_inv uuid, p_now timestamptz) returns void language sql as $$
  insert into outbound_emails (campaign_id, invitation_id, kind, audience, to_email, subject, body_text, body_html,
      message_id, in_reply_to, refs, fee, created_at, next_try_at)
  values (p_campaign, p_inv, e->>'kind', e->>'audience', lower(e->>'to'), e->>'subject', e->>'text', e->>'html',
      e->>'message_id', e->>'in_reply_to', e->>'refs', (e->>'fee')::int, p_now, p_now)
  on conflict do nothing
$$;

-- upload ----------------------------------------------------------------
create function create_campaign(p jsonb, p_now timestamptz) returns uuid language plpgsql as $$
declare cid uuid; c jsonb; i jsonb; crow uuid; iid uuid; blocked boolean; e jsonb;
begin
  insert into campaigns (id, name, file_name, status, demo, timers, errors, created_at, hard_close_at)
  values (coalesce((p->>'id')::uuid, gen_random_uuid()), p->>'name', p->>'file_name', p->>'status',
    coalesce((p->>'demo')::boolean, false), coalesce(p->'timers','{}'), p->'errors', p_now, (p->>'hard_close_at')::timestamptz)
  returning id into cid;
  for c in select * from jsonb_array_elements(coalesce(p->'creators','[]')) loop
    insert into creators (campaign_id, creator_id, name, email, niche, standard_fee, max_fee)
    values (cid, c->>'creator_id', c->>'name', lower(c->>'email'), c->>'niche', (c->>'standard_fee')::int, (c->>'max_fee')::int);
  end loop;
  for i in select * from jsonb_array_elements(coalesce(p->'invitations','[]')) loop
    select id, exists (select 1 from do_not_email d where d.email = cr.email) into crow, blocked
      from creators cr where campaign_id = cid and creator_id = i->>'creator_id';
    insert into invitations (id, campaign_id, creator_row, invite_id, position, campaign_name, deliverables, post_deadline,
        manager_email, offered_fee, state, note, last_event, closed_at, updated_at)
    values (coalesce((i->>'id')::uuid, gen_random_uuid()), cid, crow, i->>'invite_id', (i->>'position')::int, i->>'campaign_name',
        i->>'deliverables', (i->>'post_deadline')::date, lower(i->>'manager_email'), (i->>'offered_fee')::int,
        case when blocked then 'declined' else 'queued' end,
        case when blocked then 'On the do-not-email list, so never contacted' end,
        case when blocked then 'Not contacted: this creator asked earlier not to be emailed' else 'Invitation queued' end,
        case when blocked then p_now end, p_now)
    returning id into iid;
    insert into events (campaign_id, invitation_id, type, text, at)
    values (cid, iid, case when blocked then 'blocked' else 'queued' end,
        case when blocked then 'Not contacted: this creator asked earlier not to be emailed' else 'Invitation queued' end, p_now);
    if not blocked then perform put_email(i->'email', cid, iid, p_now); end if;
  end loop;
  for e in select * from jsonb_array_elements(coalesce(p->'emails','[]')) loop
    perform put_email(e, cid, null, p_now);
  end loop;
  return cid;
end $$;

-- the only writer of negotiation state ----------------------------------
-- Optimistic lock: a stale version changes nothing and returns false.
create function commit_step(p jsonb, p_now timestamptz) returns boolean language plpgsql as $$
declare inv invitations; patch jsonb := coalesce(p->'patch','{}'); e jsonb; d text; newstate text; oid uuid;
begin
  if p->>'invitation_id' is not null then
    select * into inv from invitations where id = (p->>'invitation_id')::uuid for update;
    if not found or inv.version <> (p->>'expected_version')::int then return false; end if;
    newstate := coalesce(patch->>'state', inv.state);
    if patch <> '{}'::jsonb then
      if is_terminal(inv.state) then return false; end if;
      update invitations set
        state = newstate,
        offered_fee = coalesce((patch->>'offered_fee')::int, offered_fee),
        agreed_fee = coalesce((patch->>'agreed_fee')::int, agreed_fee),
        counter_made = coalesce((patch->>'counter_made')::boolean, counter_made),
        clarified = coalesce((patch->>'clarified')::boolean, clarified),
        next_action_at = case when is_terminal(newstate) then null
                              when patch ? 'next_action_at' then (patch->>'next_action_at')::timestamptz else next_action_at end,
        closed_at = case when is_terminal(newstate) then p_now end,
        note = coalesce(patch->>'note', note),
        version = version + 1, updated_at = p_now
      where id = inv.id;
      -- a step replaces anything still waiting to go to this creator
      update outbound_emails set status = 'cancelled', error = 'Superseded before sending'
      where invitation_id = inv.id and status = 'queued' and audience = 'creator';
    end if;
    for e in select * from jsonb_array_elements(coalesce(p->'emails','[]')) loop
      perform put_email(e, inv.campaign_id, inv.id, p_now);
    end loop;
    if p->'event' is not null and p->'event' <> 'null'::jsonb then
      insert into events (campaign_id, invitation_id, type, text, at)
      values (inv.campaign_id, inv.id, p->'event'->>'type', p->'event'->>'text', p_now);
      update invitations set last_event = p->'event'->>'text' where id = inv.id;
    end if;
  end if;
  if p->'inbound' is not null and p->'inbound' <> 'null'::jsonb then
    update inbound_emails set status = p->'inbound'->>'status', reason = p->'inbound'->>'reason', locked_until = null
    where id = (p->'inbound'->>'id')::uuid;
    if p->'classification' is not null and p->'classification' <> 'null'::jsonb then
      insert into classifications (inbound_id, source, reading, rule, created_at)
      values ((p->'inbound'->>'id')::uuid, p->'classification'->>'source', p->'classification'->'reading',
              p->'classification'->>'rule', p_now)
      on conflict (inbound_id) do update set source = excluded.source, reading = excluded.reading, rule = excluded.rule;
    end if;
  end if;
  for d in select lower(x) from jsonb_array_elements_text(coalesce(p->'dne','[]')) x loop
    insert into do_not_email (email, reason, created_at) values (d, 'Asked not to be emailed', p_now) on conflict do nothing;
    update outbound_emails set status = 'cancelled', error = 'Creator asked not to be emailed'
      where to_email = d and audience = 'creator' and status = 'queued';
    for oid in select i.id from invitations i join creators c on c.id = i.creator_row
               where c.email = d and not is_terminal(i.state) for update of i loop
      update invitations set state = 'declined', next_action_at = null, closed_at = p_now, version = version + 1,
        updated_at = p_now, note = 'Asked not to be emailed', last_event = 'Creator asked not to be emailed, so this invitation was closed'
        where id = oid;
      insert into events (campaign_id, invitation_id, type, text, at)
        select campaign_id, id, 'unsubscribed', last_event, p_now from invitations where id = oid;
    end loop;
  end loop;
  return true;
end $$;

-- outbox ----------------------------------------------------------------
create function claim_outbound(p_limit int, p_cap int, p_now timestamptz) returns jsonb language plpgsql as $$
declare used int; res jsonb;
begin
  -- serialise claims so two ticks cannot both spend the last of the daily cap
  perform pg_advisory_xact_lock(727001);
  -- never email anyone on the list, whatever was queued
  update outbound_emails o set status = 'cancelled', error = 'On the do-not-email list'
    where o.status = 'queued' and o.audience = 'creator'
      and (exists (select 1 from do_not_email d where d.email = o.to_email));
  select count(*) into used from outbound_emails
    where (status = 'sent' and sent_at > p_now - interval '24 hours') or status = 'sending';
  with pick as (
    select id from outbound_emails
    where status = 'queued' and next_try_at <= p_now
    order by (kind = 'summary'), created_at, seq
    limit greatest(0, least(p_limit, p_cap - used)) for update skip locked
  ), upd as (
    update outbound_emails o set status = 'sending', locked_at = p_now, attempts = attempts + 1
    from pick where o.id = pick.id returning o.*
  )
  select coalesce(jsonb_agg(to_jsonb(upd) || jsonb_build_object(
      'max_fee', (select c.max_fee from invitations i join creators c on c.id = i.creator_row where i.id = upd.invitation_id),
      'state', (select i.state from invitations i where i.id = upd.invitation_id),
      'version', (select i.version from invitations i where i.id = upd.invitation_id)) order by (upd.kind = 'summary'), upd.created_at, upd.seq), '[]')
    into res from upd;
  return res;
end $$;

create function finish_outbound(p_id uuid, p_result text, p_error text, p_retry_at timestamptz, p_now timestamptz)
returns void language plpgsql as $$
declare o outbound_emails; i invitations; t jsonb; mins numeric;
begin
  select * into o from outbound_emails where id = p_id and status = 'sending' for update;
  if not found then return; end if;
  if p_result = 'retry' then
    update outbound_emails set status = 'queued', next_try_at = p_retry_at, error = p_error, locked_at = null where id = p_id;
    return;
  end if;
  update outbound_emails set status = p_result, error = p_error, sent_at = case when p_result = 'sent' then p_now end where id = p_id;
  if p_result <> 'sent' or o.invitation_id is null then return; end if;
  select * into i from invitations where id = o.invitation_id for update;
  select timers into t from campaigns where id = o.campaign_id;
  -- waiting starts when the email has really gone
  mins := case
    when o.kind = 'invite' and i.state = 'queued' then (t->>'reminder')::numeric
    when o.kind = 'reminder' and i.state = 'reminded' then (t->>'no_response')::numeric
    when o.kind = 'counter' and i.state = 'countered' then (t->>'silence')::numeric
    when o.kind in ('clarification','answer') and i.state = 'clarifying' then (t->>'silence')::numeric end;
  if mins is not null then
    update invitations set next_action_at = p_now + make_interval(secs => (mins * 60)::double precision),
      state = case when state = 'queued' then 'invited' else state end,
      last_event = case when state = 'queued' then 'Invitation sent' else last_event end,
      version = version + 1, updated_at = p_now where id = i.id;
  end if;
  insert into events (campaign_id, invitation_id, type, text, at)
    values (o.campaign_id, o.invitation_id, 'sent', 'Email sent: ' || o.subject, p_now);
end $$;

create function stale_outbound(p_before timestamptz) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', id, 'message_id', message_id)), '[]')
  from (select id, message_id from outbound_emails where status = 'sending' and locked_at < p_before limit 10) s
$$;

create function send_stats(p_now timestamptz) returns jsonb language sql stable as $$
  select jsonb_build_object('sent_24h', count(*) filter (where status = 'sent' and sent_at > p_now - interval '24 hours'),
    'queued', count(*) filter (where status = 'queued')) from outbound_emails
$$;

-- inbox -----------------------------------------------------------------
create function known_message_ids(p_ids jsonb) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(message_id), '[]') from inbound_emails
  where message_id in (select jsonb_array_elements_text(p_ids))
$$;

-- what a message could belong to; the server decides, in order, from these candidates
create function match_candidates(p_ids jsonb, p_email text, p_bare text) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'by_header', coalesce((select jsonb_agg(jsonb_build_object('message_id', o.message_id, 'audience', o.audience,
        'invitation_id', o.invitation_id, 'campaign_id', o.campaign_id, 'kind', o.kind))
      from outbound_emails o where o.message_id in (select jsonb_array_elements_text(p_ids))), '[]'),
    'by_sender', coalesce((select jsonb_agg(x order by x.created_at desc) from (
        select i.id as invitation_id, i.campaign_id, i.invite_id, not is_terminal(i.state) as open, k.created_at
        from invitations i join creators c on c.id = i.creator_row join campaigns k on k.id = i.campaign_id
        where c.email = p_email or (p_bare is not null and split_part(split_part(c.email,'@',1),'+',1) || '@' || split_part(c.email,'@',2) = p_bare)
        order by k.created_at desc limit 200) x), '[]'))
$$;

create function add_inbound(p jsonb) returns uuid language sql as $$
  insert into inbound_emails (message_id, campaign_id, invitation_id, from_email, subject, body_raw, body_text, kind,
    simulated, received_at, status, reason)
  values (p->>'message_id', (p->>'campaign_id')::uuid, (p->>'invitation_id')::uuid, lower(p->>'from_email'), coalesce(p->>'subject',''),
    coalesce(p->>'body_raw',''), coalesce(p->>'body_text',''), coalesce(p->>'kind','reply'), coalesce((p->>'simulated')::boolean,false),
    (p->>'received_at')::timestamptz, p->>'status', p->>'reason')
  on conflict (message_id) do nothing returning id
$$;

-- oldest unprocessed message per invitation, leased so concurrent ticks skip it
create function claim_inbound(p_limit int, p_now timestamptz, p_lease_secs int) returns jsonb language plpgsql as $$
declare res jsonb;
begin
  with pick as (
    select m.id from inbound_emails m
    where m.status in ('received','pending_ai') and (m.locked_until is null or m.locked_until < p_now)
      and not exists (select 1 from inbound_emails n where n.invitation_id = m.invitation_id and n.id <> m.id
        and n.status in ('received','pending_ai') and (n.received_at, n.id) < (m.received_at, m.id))
    order by m.received_at limit p_limit for update skip locked
  ), upd as (
    update inbound_emails m set locked_until = p_now + make_interval(secs => p_lease_secs) from pick where m.id = pick.id returning m.*
  ) select coalesce(jsonb_agg(to_jsonb(upd) order by received_at), '[]') into res from upd;
  return res;
end $$;

-- the retry time keeps "one attempt per tick" true even if a tick loops
create function defer_inbound(p_id uuid, p_until timestamptz) returns void language sql as $$
  update inbound_emails set status = 'pending_ai', attempts = attempts + 1, locked_until = p_until where id = p_id
$$;

create function get_invitation(p_id uuid) returns jsonb language sql stable as $$
  select inv_json(i) from invitations i where id = p_id
$$;

-- timers ----------------------------------------------------------------
-- An unread reply or an unsent email holds a timer, until the hard close (plus grace for an unread reply).
create function due_invitations(p_now timestamptz, p_only_hard boolean, p_limit int) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(inv_json(i)), '[]') from (
    select i.* from invitations i join campaigns k on k.id = i.campaign_id
    where not is_terminal(i.state) and k.status = 'active' and (
      (k.hard_close_at <= p_now and (k.hard_close_at + interval '3 minutes' <= p_now or not exists (
          select 1 from inbound_emails m where m.invitation_id = i.id and m.status in ('received','pending_ai'))))
      or (not p_only_hard and i.next_action_at <= p_now
        and not exists (select 1 from inbound_emails m where m.invitation_id = i.id and m.status in ('received','pending_ai'))
        and not exists (select 1 from outbound_emails o where o.invitation_id = i.id and o.audience = 'creator' and o.status in ('queued','sending'))))
    order by k.hard_close_at, i.position limit p_limit) s join invitations i on i.id = s.id
$$;

create function ready_campaigns() returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(k.id), '[]') from campaigns k where k.status = 'active'
    and not exists (select 1 from invitations i where i.campaign_id = k.id and not is_terminal(i.state))
$$;

create function settle_campaign(p_id uuid, p_emails jsonb, p_now timestamptz) returns boolean language plpgsql as $$
declare e jsonb;
begin
  update campaigns set status = 'settled', settled_at = p_now where id = p_id and status = 'active'
    and not exists (select 1 from invitations i where i.campaign_id = p_id and not is_terminal(i.state));
  if not found then return false; end if;
  for e in select * from jsonb_array_elements(p_emails) loop perform put_email(e, p_id, null, p_now); end loop;
  insert into events (campaign_id, type, text, at) values (p_id, 'settled', 'Every invitation is settled, so the summary was queued', p_now);
  return true;
end $$;

-- misc ------------------------------------------------------------------
create function take_lease(p_key text, p_now timestamptz, p_secs int) returns boolean language plpgsql as $$
begin
  insert into app_state (key, until) values (p_key, p_now + make_interval(secs => p_secs))
  on conflict (key) do update set until = excluded.until where app_state.until is null or app_state.until <= p_now;
  return found;
end $$;

create function set_state(p_key text, p_value jsonb) returns void language sql as $$
  insert into app_state (key, value) values (p_key, p_value) on conflict (key) do update set value = excluded.value
$$;
create function get_state(p_key text) returns jsonb language sql stable as $$ select value from app_state where key = p_key $$;

create function hit_rate_limit(p_key text, p_limit int, p_window_secs int, p_now timestamptz) returns boolean language plpgsql as $$
declare n int;
begin
  insert into rate_limits (key, window_start, count) values (p_key, p_now, 1)
  on conflict (key) do update set
    count = case when rate_limits.window_start < p_now - make_interval(secs => p_window_secs) then 1 else rate_limits.count + 1 end,
    window_start = case when rate_limits.window_start < p_now - make_interval(secs => p_window_secs) then p_now else rate_limits.window_start end
  returning count into n;
  return n <= p_limit;
end $$;

create function log_event(p_campaign uuid, p_inv uuid, p_type text, p_text text, p_now timestamptz) returns void language sql as $$
  insert into events (campaign_id, invitation_id, type, text, at) values (p_campaign, p_inv, p_type, p_text, p_now)
$$;

-- reads for the pages ----------------------------------------------------
create function campaign_view(p_id uuid) returns jsonb language sql stable as $$
  select to_jsonb(k) || jsonb_build_object(
    'invitations', coalesce((select jsonb_agg(inv_json(i) order by i.position) from invitations i where i.campaign_id = k.id), '[]'),
    'outbound', coalesce((select jsonb_agg(to_jsonb(o) - 'body_html' order by o.seq) from outbound_emails o where o.campaign_id = k.id), '[]'),
    'inbound', coalesce((select jsonb_agg((to_jsonb(m) - 'body_raw') || jsonb_build_object('classification', to_jsonb(c)) order by m.received_at)
        from inbound_emails m left join classifications c on c.inbound_id = m.id where m.campaign_id = k.id), '[]'),
    'events', coalesce((select jsonb_agg(to_jsonb(e) order by e.id) from events e where e.campaign_id = k.id), '[]'))
  from campaigns k where k.id = p_id
$$;

create function list_campaigns(p_limit int) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(x order by x.created_at desc), '[]') from (
    select k.id, k.name, k.file_name, k.status, k.demo, k.created_at, k.hard_close_at, k.settled_at,
      coalesce(jsonb_array_length(case when jsonb_typeof(k.errors) = 'array' then k.errors end), 0) as error_count,
      (select coalesce(jsonb_agg(jsonb_build_object('state', i.state, 'agreed_fee', i.agreed_fee, 'standard_fee', c.standard_fee,
        'at_max', i.agreed_fee = c.max_fee and c.max_fee > c.standard_fee, 'closed_at', i.closed_at,
        'replied', exists (select 1 from inbound_emails m where m.invitation_id = i.id and m.kind = 'reply'),
        'contacted', exists (select 1 from outbound_emails o where o.invitation_id = i.id and o.kind = 'invite' and o.status = 'sent'))
        order by i.position), '[]') from invitations i join creators c on c.id = i.creator_row where i.campaign_id = k.id) as invitations
    from campaigns k order by k.created_at desc limit p_limit) x
$$;

create function mail_view(p_limit int) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'sent', coalesce((select jsonb_agg(x) from (select o.id, o.campaign_id, k.name as campaign, o.kind, o.audience, o.to_email, o.subject,
        o.body_text, o.status, o.error, o.created_at, o.sent_at from outbound_emails o join campaigns k on k.id = o.campaign_id
        order by coalesce(o.sent_at, o.created_at) desc limit p_limit) x), '[]'),
    'inbox', coalesce((select jsonb_agg(x) from (select m.id, m.campaign_id, m.from_email, m.subject, m.body_text, m.kind, m.status, m.reason,
        m.simulated, m.received_at from inbound_emails m where m.status in ('unmatched','late') order by m.received_at desc limit p_limit) x), '[]'))
$$;

-- only the server (service role) may touch any of this ---------------------
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    revoke execute on all functions in schema public from public, anon, authenticated;
    revoke all on all tables in schema public from anon, authenticated;
    grant all on all tables in schema public to service_role;
    grant usage on all sequences in schema public to service_role;
    grant execute on all functions in schema public to service_role;
  end if;
end $$;
