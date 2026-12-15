-- Trip planner, phase 2: currencies, flights, costs and checklist tasks.
-- Run this once in the Supabase SQL editor, after 0001_core.sql.

-- Fixed exchange rates of the trip: units of each currency for 1 unit of the home currency.
-- Example: {"JPY": 158, "TWD": 32} with home currency USD.
alter table public.trips add column rates jsonb not null default '{}'::jsonb;

-- ---------------------------------------------------------------- tables

create table public.flights (
  id            uuid primary key default gen_random_uuid(),
  trip_id       uuid not null references public.trips(id) on delete cascade,
  airline       text not null default '',
  number        text not null,                -- for example 'CI101'
  from_place_id uuid not null references public.places(id) on delete cascade,
  to_place_id   uuid not null references public.places(id) on delete cascade,
  dep_date      date not null,                -- local date at the departure airport
  dep_time      time,                         -- local time at the departure airport
  arr_date      date not null,                -- local date at the arrival airport
  arr_time      time,                         -- local time at the arrival airport
  confirmation  text not null default '',
  notes         text not null default '',
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (arr_date >= dep_date)
);

-- A flight is a row in the day plan of its departure date.
-- The stop of a flight has place_id = the departure airport.
alter table public.stops add column flight_id uuid references public.flights(id) on delete cascade;
create unique index stops_one_per_flight on public.stops (flight_id) where flight_id is not null;

create table public.costs (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips(id) on delete cascade,
  name       text not null,
  type       text not null default 'extras'
             check (type in ('flights', 'lodging', 'food', 'transport', 'activities', 'shopping', 'extras')),
  currency   text not null default 'USD',
  est_low    numeric,
  est_high   numeric,
  actual     numeric,
  date       date,                            -- optional; see costDate() in the app
  place_id   uuid references public.places(id)  on delete set null,
  hotel_id   uuid references public.hotels(id)  on delete set null,
  flight_id  uuid references public.flights(id) on delete set null,
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.tasks (
  id         uuid primary key default gen_random_uuid(),
  trip_id    uuid not null references public.trips(id) on delete cascade,
  text       text not null,
  due_date   date,
  done       boolean not null default false,
  place_id   uuid references public.places(id)  on delete set null,
  hotel_id   uuid references public.hotels(id)  on delete set null,
  flight_id  uuid references public.flights(id) on delete set null,
  notes      text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index on public.flights (trip_id);
create index on public.costs (trip_id);
create index on public.tasks (trip_id);

-- ---------------------------------------------------------------- updated_at

do $$
declare t text;
begin
  foreach t in array array['flights','costs','tasks'] loop
    execute format('create trigger touch before update on public.%I for each row execute function public.touch_updated_at()', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- row-level security

alter table public.flights enable row level security;
alter table public.costs   enable row level security;
alter table public.tasks   enable row level security;

do $$
declare t text;
begin
  foreach t in array array['flights','costs','tasks'] loop
    execute format('create policy %I on public.%I for all using (public.is_trip_member(trip_id)) with check (public.is_trip_member(trip_id))', t || '_member_all', t);
  end loop;
end $$;
