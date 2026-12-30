-- Covered: database setup.
-- In Supabase, open SQL Editor, paste this whole file, and press Run.
-- Phones can't touch these tables directly. Everything goes through the functions below.

create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  join_code text not null,
  admin_code text not null
);
create table if not exists public.staff (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) between 1 and 40),
  role text not null check (role in ('Host','Busser','Expediter','Waiter','Barback','Bartender','Prep cook','Cook','Dishwasher','Manager')),
  is_admin boolean not null default false,
  wants_more boolean not null default false,
  learning boolean not null default false,
  pin_hash text,
  pin_misses int not null default 0
);
create unique index if not exists staff_name on public.staff (lower(trim(name)));
create table if not exists public.devices (
  user_id uuid primary key references auth.users on delete cascade,
  staff_id uuid not null references public.staff on delete cascade
);
create table if not exists public.shifts (
  id uuid primary key default gen_random_uuid(),
  staff_id uuid not null references public.staff on delete cascade,
  day date not null,
  starts int not null check (starts between 0 and 1439),
  ends int not null check (ends > starts and ends - starts <= 960),
  role text not null,
  status text not null default 'held' check (status in ('held','open','offered')),
  offered_to uuid references public.staff on delete set null
);
create index if not exists shifts_day on public.shifts (day);
create table if not exists public.history (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  note text not null
);

alter table public.settings enable row level security;
alter table public.staff enable row level security;
alter table public.devices enable row level security;
alter table public.shifts enable row level security;
alter table public.history enable row level security;
revoke all on public.settings, public.staff, public.devices, public.shifts, public.history from anon, authenticated;

insert into public.settings (id, join_code, admin_code)
values (1, substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), substr(replace(gen_random_uuid()::text, '-', ''), 1, 12))
on conflict (id) do nothing;

-- Helpers (not callable from phones)
create or replace function public._me() returns public.staff language sql stable security definer set search_path = '' as $$
  select s from public.staff s join public.devices d on d.staff_id = s.id where d.user_id = auth.uid()
$$;
create or replace function public._need_me() returns public.staff language plpgsql stable security definer set search_path = '' as $$
declare m public.staff;
begin
  m := public._me();
  if m.id is null then raise exception 'Please join the crew first.'; end if;
  return m;
end $$;
create or replace function public._need_admin() returns public.staff language plpgsql stable security definer set search_path = '' as $$
declare m public.staff;
begin
  m := public._need_me();
  if not m.is_admin then raise exception 'Only a manager can do that.'; end if;
  return m;
end $$;
create or replace function public._today() returns date language sql stable set search_path = '' as $$
  select (now() at time zone 'America/Los_Angeles')::date
$$;
create or replace function public._pin(p_id uuid, p_pin text) returns text language sql immutable set search_path = '' as $$
  select encode(sha256(convert_to(p_id::text || ':' || p_pin, 'UTF8')), 'hex')
$$;
create or replace function public._label(s public.shifts) returns text language sql immutable set search_path = '' as $$
  select to_char(s.day, 'Dy Mon FMDD') || ', ' || to_char(time '00:00' + s.starts * interval '1 minute', 'FMHH12:MI AM')
$$;
create or replace function public._clash(p_staff uuid, s public.shifts) returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shifts x where x.staff_id = p_staff and x.id <> s.id
    and (x.day - s.day) * 1440 + x.starts < s.ends and (x.day - s.day) * 1440 + x.ends > s.starts)
$$;
create or replace function public._link_device(p_staff uuid) returns void language sql security definer set search_path = '' as $$
  insert into public.devices (user_id, staff_id) values (auth.uid(), p_staff)
  on conflict (user_id) do update set staff_id = excluded.staff_id
$$;

-- Joining
create or replace function public.roster(p_code text) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from public.settings where join_code = p_code) then
    raise exception 'That invite link is not working. Ask for a new one.';
  end if;
  return (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role, 'joined', pin_hash is not null) order by name), '[]'::jsonb) from public.staff);
end $$;

create or replace function public.join_crew(p_code text, p_staff uuid, p_pin text) returns text language plpgsql security definer set search_path = '' as $$
declare p public.staff;
begin
  if auth.uid() is null or not exists (select 1 from public.settings where join_code = p_code) then
    raise exception 'That invite link is not working. Ask for a new one.';
  end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'Use a 4-digit PIN.'; end if;
  select * into p from public.staff where id = p_staff for update;
  if p.id is null then raise exception 'That name is no longer on the list.'; end if;
  if p.pin_misses >= 5 then return 'locked'; end if;
  if p.pin_hash is null then
    update public.staff set pin_hash = public._pin(p.id, p_pin) where id = p.id;
  elsif p.pin_hash <> public._pin(p.id, p_pin) then
    update public.staff set pin_misses = pin_misses + 1 where id = p.id;
    return 'wrong';
  end if;
  update public.staff set pin_misses = 0 where id = p.id;
  perform public._link_device(p.id);
  return 'ok';
end $$;

create or replace function public.start_admin(p_code text, p_name text, p_role text, p_pin text) returns text language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if auth.uid() is null or not exists (select 1 from public.settings where admin_code = p_code) then raise exception 'That setup code is not right.'; end if;
  if p_pin is null or p_pin !~ '^[0-9]{4}$' then raise exception 'Use a 4-digit PIN.'; end if;
  select id into v_id from public.staff where lower(trim(name)) = lower(trim(p_name));
  if v_id is null then insert into public.staff (name, role) values (trim(p_name), p_role) returning id into v_id; end if;
  update public.staff set is_admin = true, pin_hash = public._pin(id, p_pin), pin_misses = 0 where id = v_id;
  perform public._link_device(v_id);
  return 'ok';
end $$;

-- Everything a phone needs to draw the app
create or replace function public.get_state() returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.staff;
begin
  m := public._me();
  if m.id is null then return null; end if;
  return jsonb_build_object(
    'me', m.id,
    'staff', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'role', role, 'is_admin', is_admin, 'wants_more', wants_more,
      'learning', case when m.is_admin or id = m.id then learning else false end, 'joined', pin_hash is not null) order by name), '[]'::jsonb) from public.staff),
    'shifts', (select coalesce(jsonb_agg(jsonb_build_object('id', id, 'staff_id', staff_id, 'day', day, 'starts', starts, 'ends', ends, 'role', role, 'status', status, 'offered_to', offered_to) order by day, starts), '[]'::jsonb)
      from public.shifts where day >= public._today() - 14),
    'history', case when m.is_admin then (select coalesce(jsonb_agg(jsonb_build_object('at', h.at, 'note', h.note) order by h.id desc), '[]'::jsonb) from (select * from public.history order by id desc limit 40) h) else '[]'::jsonb end,
    'join_code', case when m.is_admin then (select join_code from public.settings) end);
end $$;

-- Shifts
create or replace function public.drop_shift(p_shift uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff; s public.shifts;
begin
  m := public._need_me();
  select * into s from public.shifts where id = p_shift for update;
  if s.id is null or s.staff_id <> m.id then raise exception 'That shift is not yours anymore.'; end if;
  if s.day < public._today() then raise exception 'That shift has already passed.'; end if;
  update public.shifts set status = 'open', offered_to = null where id = s.id;
  insert into public.history (note) values (m.name || ' put ' || public._label(s) || ' (' || s.role || ') up for grabs');
end $$;

create or replace function public.keep_shift(p_shift uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff; s public.shifts;
begin
  m := public._need_me();
  select * into s from public.shifts where id = p_shift for update;
  if s.id is null or s.staff_id <> m.id then raise exception 'Someone already took that shift.'; end if;
  update public.shifts set status = 'held', offered_to = null where id = s.id;
  if s.status <> 'held' then insert into public.history (note) values (m.name || ' kept ' || public._label(s)); end if;
end $$;

create or replace function public.offer_shift(p_shift uuid, p_to uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff; s public.shifts; t public.staff;
begin
  m := public._need_me();
  select * into s from public.shifts where id = p_shift for update;
  select * into t from public.staff where id = p_to;
  if s.id is null or s.staff_id <> m.id then raise exception 'That shift is not yours anymore.'; end if;
  if s.day < public._today() then raise exception 'That shift has already passed.'; end if;
  if t.id is null or t.id = m.id or t.role <> s.role then raise exception 'You can only offer it to another %.', lower(s.role); end if;
  update public.shifts set status = 'offered', offered_to = t.id where id = s.id;
  insert into public.history (note) values (m.name || ' offered ' || public._label(s) || ' to ' || t.name);
end $$;

create or replace function public.take_shift(p_shift uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff; s public.shifts; v_from text;
begin
  m := public._need_me();
  select * into s from public.shifts where id = p_shift for update;  -- the lock makes "first to tap" fair
  if s.id is null or s.status = 'held' or (s.status = 'offered' and s.offered_to is distinct from m.id) then raise exception 'Someone beat you to it.'; end if;
  if s.staff_id = m.id then raise exception 'That is your own shift.'; end if;
  if s.day < public._today() then raise exception 'That shift has already passed.'; end if;
  if s.role <> m.role then raise exception 'That shift is for a %.', lower(s.role); end if;
  if public._clash(m.id, s) then raise exception 'You already work then.'; end if;
  select name into v_from from public.staff where id = s.staff_id;
  update public.shifts set staff_id = m.id, status = 'held', offered_to = null where id = s.id;
  insert into public.history (note) values (m.name || ' took ' || public._label(s) || ' (' || s.role || ') from ' || v_from);
end $$;

create or replace function public.decline_offer(p_shift uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff; s public.shifts;
begin
  m := public._need_me();
  select * into s from public.shifts where id = p_shift for update;
  if s.id is null or s.status <> 'offered' or s.offered_to is distinct from m.id then return; end if;
  update public.shifts set status = 'held', offered_to = null where id = s.id;
  insert into public.history (note) values (m.name || ' passed on ' || public._label(s));
end $$;

create or replace function public.set_wishes(p_more boolean, p_learning boolean) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff;
begin
  m := public._need_me();
  update public.staff set wants_more = coalesce(p_more, false), learning = coalesce(p_learning, false) where id = m.id;
end $$;

-- Manager only
create or replace function public.save_person(p_id uuid, p_name text, p_role text, p_admin boolean) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff;
begin
  m := public._need_admin();
  if p_id is null then insert into public.staff (name, role, is_admin) values (trim(p_name), p_role, coalesce(p_admin, false));
  else update public.staff set name = trim(p_name), role = p_role, is_admin = case when id = m.id then true else coalesce(p_admin, false) end where id = p_id; end if;
exception when unique_violation then raise exception 'Someone already has that name. Add a last initial.';
end $$;

create or replace function public.remove_person(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff;
begin
  m := public._need_admin();
  if p_id = m.id then raise exception 'You can’t remove yourself.'; end if;
  update public.shifts set status = 'held' where offered_to = p_id;
  delete from public.staff where id = p_id;
end $$;

create or replace function public.reset_person(p_id uuid) returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._need_admin();
  delete from public.devices where staff_id = p_id;
  update public.staff set pin_hash = null, pin_misses = 0 where id = p_id;
end $$;

create or replace function public.new_join_code() returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public._need_admin();
  update public.settings set join_code = substr(replace(gen_random_uuid()::text, '-', ''), 1, 12) where id = 1;
end $$;

-- Saves a whole week. Shifts that didn't change keep their "up for grabs" status.
create or replace function public.save_week(p_monday date, p_rows jsonb) returns void language plpgsql security definer set search_path = '' as $$
declare m public.staff; r record; v_id uuid; v_role text; v_shift uuid; v_keep uuid[] := '{}';
begin
  m := public._need_admin();
  if jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 500 then raise exception 'That schedule is too long to save.'; end if;
  for r in select * from jsonb_to_recordset(p_rows) as x(name text, role text, day date, starts int, ends int) loop
    if r.day < p_monday or r.day > p_monday + 6 then raise exception '% has a shift outside this week.', r.name; end if;
    v_id := null;
    select id, role into v_id, v_role from public.staff where lower(trim(name)) = lower(trim(r.name));
    if v_id is null then insert into public.staff (name, role) values (trim(r.name), r.role) returning id, role into v_id, v_role; end if;
    v_shift := null;
    select id into v_shift from public.shifts where staff_id = v_id and day = r.day and starts = r.starts and ends = r.ends and not (id = any (v_keep)) limit 1;
    if v_shift is null then insert into public.shifts (staff_id, day, starts, ends, role) values (v_id, r.day, r.starts, r.ends, v_role) returning id into v_shift; end if;
    v_keep := v_keep || v_shift;
  end loop;
  delete from public.shifts where day between p_monday and p_monday + 6 and not (id = any (v_keep));
  insert into public.history (note) values (m.name || ' saved the schedule for the week of ' || to_char(p_monday, 'Mon FMDD'));
end $$;

-- Lock the doors: only signed-in phones, and only the functions meant for them.
revoke execute on all functions in schema public from public, anon, authenticated;
grant execute on function public.roster(text), public.join_crew(text, uuid, text), public.start_admin(text, text, text, text), public.get_state(),
  public.drop_shift(uuid), public.keep_shift(uuid), public.offer_shift(uuid, uuid), public.take_shift(uuid), public.decline_offer(uuid), public.set_wishes(boolean, boolean),
  public.save_person(uuid, text, text, boolean), public.remove_person(uuid), public.reset_person(uuid), public.new_join_code(), public.save_week(date, jsonb)
  to authenticated;

-- Your private setup code. Copy it: you need it once, to make yourself the manager.
select admin_code as "Your setup code (keep it private)" from public.settings;
