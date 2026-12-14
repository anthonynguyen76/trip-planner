-- Trip planner, phase 1 schema.
-- Run this once in the Supabase SQL editor (or with `supabase db push`).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- tables

create table public.trips (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  start_date    date not null,
  end_date      date not null,
  home_currency text not null default 'USD',
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (end_date >= start_date)
);

create table public.trip_members (
  trip_id    uuid not null references public.trips(id) on delete cascade,
  email      text not null,
  role       text not null default 'editor' check (role in ('owner', 'editor')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (trip_id, email)
);

create table public.categories (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips(id) on delete cascade,
  name       text not null,
  color      text not null default '#6b7280',
  position   int  not null default 0,
  updated_at timestamptz not null default now()
);

create table public.places (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips(id) on delete cascade,
  google_place_id text,
  name            text not null,          -- English name
  local_name      text,                   -- name in the local language
  local_lang      text,                   -- for example 'ja', 'zh-TW'
  country_code    text,
  lat             double precision not null,
  lng             double precision not null,
  address         text,
  category_id     uuid references public.categories(id) on delete set null,
  priority        text not null default 'optional' check (priority in ('must', 'optional')),
  notes           text not null default '',
  links           jsonb not null default '[]'::jsonb,  -- [{ "label": "...", "url": "..." }]
  website         text,
  phone           text,
  rating          numeric,
  hours           jsonb,                  -- Google regularOpeningHours.periods
  hours_text      jsonb,                  -- Google weekdayDescriptions
  utc_offset_min  int,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create table public.hotels (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips(id) on delete cascade,
  place_id     uuid not null references public.places(id) on delete cascade,
  check_in     date not null,
  check_out    date not null,
  confirmation text not null default '',
  notes        text not null default '',
  updated_at   timestamptz not null default now(),
  check (check_out > check_in)
);

create table public.days (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips(id) on delete cascade,
  date       date not null,
  title      text not null default '',
  note       text not null default '',
  end_mode   text not null default 'TRANSIT',   -- mode of the leg from the last stop to the hotel
  updated_at timestamptz not null default now(),
  unique (trip_id, date)
);

create table public.stops (
  id           uuid primary key default gen_random_uuid(),
  trip_id      uuid not null references public.trips(id) on delete cascade,
  day_id       uuid not null references public.days(id) on delete cascade,
  place_id     uuid not null references public.places(id) on delete cascade,
  position     double precision not null default 0,
  start_time   time,
  duration_min int,
  mode         text not null default 'TRANSIT',  -- mode of the leg that arrives at this stop
  notes        text not null default '',
  updated_at   timestamptz not null default now()
);

-- Route cache, so that the app asks Google only once for each leg.
create table public.legs (
  id              uuid primary key default gen_random_uuid(),
  trip_id         uuid not null references public.trips(id) on delete cascade,
  origin_place_id uuid not null references public.places(id) on delete cascade,
  dest_place_id   uuid not null references public.places(id) on delete cascade,
  mode            text not null,
  duration_s      int,
  distance_m      int,
  path            jsonb,           -- [[lat, lng], ...]
  status          text not null default 'ok' check (status in ('ok', 'no_route')),
  updated_at      timestamptz not null default now(),
  unique (origin_place_id, dest_place_id, mode)
);

create index on public.trip_members (lower(email));
create index on public.categories (trip_id);
create index on public.places (trip_id);
create index on public.hotels (trip_id);
create index on public.days (trip_id);
create index on public.stops (trip_id);
create index on public.stops (day_id);
create index on public.legs (trip_id);

-- ---------------------------------------------------------------- updated_at

create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

do $$
declare t text;
begin
  foreach t in array array['trips','trip_members','categories','places','hotels','days','stops','legs'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- access helpers

create or replace function public.my_email() returns text
language sql stable as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

create or replace function public.is_trip_member(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members m where m.trip_id = t and lower(m.email) = public.my_email())
$$;

create or replace function public.is_trip_owner(t uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from trip_members m where m.trip_id = t and lower(m.email) = public.my_email() and m.role = 'owner')
$$;

-- Makes a trip, its owner, its days and a starting list of categories in one call.
create or replace function public.create_trip(p_name text, p_start date, p_end date, p_home_currency text default 'USD')
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v_id uuid;
  v_email text := public.my_email();
begin
  if v_email = '' then
    raise exception 'Sign in first';
  end if;
  insert into trips (name, start_date, end_date, home_currency, created_by)
  values (p_name, p_start, p_end, coalesce(p_home_currency, 'USD'), auth.uid())
  returning id into v_id;

  insert into trip_members (trip_id, email, role) values (v_id, v_email, 'owner');

  insert into days (trip_id, date)
  select v_id, d::date from generate_series(p_start, p_end, interval '1 day') d;

  insert into categories (trip_id, name, color, position) values
    (v_id, 'Sight',     '#2563eb', 1),
    (v_id, 'Food',      '#ea580c', 2),
    (v_id, 'Shopping',  '#db2777', 3),
    (v_id, 'Kids',      '#16a34a', 4),
    (v_id, 'Nature',    '#0d9488', 5),
    (v_id, 'Transport', '#64748b', 6),
    (v_id, 'Other',     '#6b7280', 7);
  return v_id;
end $$;

-- ---------------------------------------------------------------- row-level security

alter table public.trips        enable row level security;
alter table public.trip_members enable row level security;
alter table public.categories   enable row level security;
alter table public.places       enable row level security;
alter table public.hotels       enable row level security;
alter table public.days         enable row level security;
alter table public.stops        enable row level security;
alter table public.legs         enable row level security;

create policy trips_select on public.trips for select using (public.is_trip_member(id));
create policy trips_update on public.trips for update using (public.is_trip_member(id));
create policy trips_delete on public.trips for delete using (public.is_trip_owner(id));
-- Trips are made only through create_trip().

create policy members_select on public.trip_members for select using (public.is_trip_member(trip_id));
create policy members_insert on public.trip_members for insert with check (public.is_trip_owner(trip_id));
create policy members_update on public.trip_members for update using (public.is_trip_owner(trip_id));
create policy members_delete on public.trip_members for delete using (public.is_trip_owner(trip_id) and lower(email) <> public.my_email());

do $$
declare t text;
begin
  foreach t in array array['categories','places','hotels','days','stops','legs'] loop
    execute format('create policy %I on public.%I for all using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id))', t || '_member_all', t);
  end loop;
end $$;

grant execute on function public.create_trip(text, date, date, text) to authenticated;
