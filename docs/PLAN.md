# Trip planner: plan

A group trip planner. Members sign in with Google, add places of interest, put them into a day-by-day itinerary, and see each day on a Google map with real routes. The first trip is "Taiwan + Japan Family Trip — Feb 2027". The planner keeps a list of trips for later use.

## Decisions

| Subject | Decision |
|---|---|
| Platform | Hosted web app (a Claude artifact blocks Google Maps) |
| Code | React + Vite + TypeScript |
| Hosting | Vercel, deploys from the owner's GitHub repository |
| Database | Supabase (Postgres) with row-level security |
| Sign-in | Google sign-in through Supabase; the owner invites members by email |
| Map | Google Maps JavaScript API, Places API (New), Routes (Maps JS `routes` library) |
| Trips | One planner, list of trips |
| Hotels | Several per trip, each with check-in and check-out dates |
| Days | Ordered stops, start time and duration per stop, day note |
| Legs | Travel mode per leg (transit by default), real route and time from Google |
| Map for a day | Numbered pins, real routes, hotel at start and end; ideas as grey pins |
| Add a place | Search by name, click on the map, paste a Google Maps link |
| Place data | Category + priority, notes + links, Google details (hours, rating, photo), cost |
| Categories | Own list per trip |
| Unscheduled places | Ideas list |
| Group | Shared edit only (no votes, comments, or "who changed") |
| Updates | Other members see changes on page refresh |
| Names | English + local language of the destination |
| Costs | Cost list: estimate low + high, actual; local currency + USD, fixed rate per trip; a cost can link to a place, hotel, flight or nothing; fixed cost types (Flights, Lodging, Food, Transport, Activities, Shopping, Extras) with subtotals; optional date for day totals (else the flight date, the hotel check-in date, or the day of the place); miles go in the notes |
| Flights | Flight items with times and confirmation; arc on the map; a row inside the day plan (route to the departure airport, the clock continues from the landing time); kept in the Bookings tab with the hotels |
| Checklist | Tasks with due dates, a done box and an optional link; booked items import as done |
| Phone | Phone layout; offline read and edit; last change that reaches the database wins |

## Structure

```
 Phone / laptop browser
 +------------------------------------------------+
 | React + Vite app (PWA, installable)            |
 |  - local copy of trips (IndexedDB)    [phase 3]|
 |  - outbox: offline edits wait here    [phase 3]|
 +------------------------------------------------+
     |                  |                    |
     v                  v                    v
 Supabase           Google Maps         Vercel function
 - Postgres         - Maps JS (map)     - api/expand-link: expands
 - Google sign-in   - Places (search,     short Google Maps links
 - row security       hours, photo)
                    - Routes (legs)
     ^
     |  deploy on each push
 GitHub repo ---> Vercel
```

## Data model

```
 trips ---------+-- trip_members (email, owner | editor)
  name, dates,  +-- currencies (code, fixed rate to home)     [phase 2]
  home currency +-- categories (name, color)
                +-- places (name, local name, lat/lng, Google id, category,
                |           priority, notes, links, Google details)
                +-- hotels (place, check-in, check-out, confirmation)
                +-- days (date, note, end-leg mode)
                |    '-- stops (place, position, start time, duration, mode of leg to this stop)
                +-- legs (cache: origin place, destination place, mode -> time, distance, path)
                +-- flights                                    [phase 2]
                +-- costs                                      [phase 2]
                '-- tasks                                      [phase 2]

 Place with no stop and no hotel = ideas list.
```

A day starts at the hotel of the night before and ends at the hotel of the night of that day:

```
 day D:  [hotel where check_in <= D-1 < check_out]  -> stops ->  [hotel where check_in <= D < check_out]
```

## Phases

```
 Phase 1: core (usable)          Phase 2: money + bookings      Phase 3: offline
 ------------------------        -------------------------      ----------------
 sign-in, trips, members         costs (estimate + actual)      PWA install
 places: search, click,          fixed rates, USD totals        local copy
   pasted link                   flights + map arcs             outbox + sync
 categories, priority, ideas     checklist with due dates       last change wins
 hotels by date                  import: costs, flights,
 days, stops, times, notes         tasks
 map: pins, routes, legs
 English + local names
 import: hotels, days, places
```

## Japan import

| Part of the source doc | Goes to | Phase |
|---|---|---|
| Booked hotels: MONday Ueno, Sheraton Grande Tokyo Bay, Mystays Omori | Hotels | 1 |
| Plan A, Feb 9–23 | Days and stops, no times | 1 |
| Day text | Day note | 1 |
| Japan and Taiwan sights, restaurants, shops not on a day | Ideas list | 1 |
| 4 flights | Flights | 2 |
| Paid costs and estimates (¥158, NT$32 to 1 USD) | Cost list | 2 |
| Booking timeline and dated actions | Checklist | 2 |
| Hong Kong (Plan B), hotel candidates, guide text | Not imported | – |

The Taipei nights (Feb 19–22) have no hotel until it is booked.
