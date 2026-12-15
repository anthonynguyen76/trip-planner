# Trip planner

A group trip planner. Members sign in with Google, add places, put them into a day-by-day itinerary, and see each day on a Google map with real routes. The planner also keeps flights, costs and a checklist.

- Plan and decisions: [docs/PLAN.md](docs/PLAN.md)
- Setup (Google Cloud, Supabase, Vercel): [docs/SETUP.md](docs/SETUP.md)
- Database schema: [supabase/migrations/](supabase/migrations/) (run the files in number order)
- Japan trip import file: [data/taiwan-japan-2027.json](data/taiwan-japan-2027.json)

## Commands

| Command | What it does |
|---|---|
| `npm run dev` | Starts the app at http://localhost:5173 |
| `npm test` | Runs the tests |
| `npm run build` | Type-checks and builds the app into `dist/` |
| `npm run lint` | Checks the code |

## Code map

```
 src/
  App.tsx                 sign-in, routes, Google Maps loader
  components/
    TripList.tsx          list of trips, new trip, import
    TripPage.tsx          tabs, map content, add-from-map dialog
    DayPanel.tsx          itinerary of one day: drag and drop, times, legs
    IdeasPanel.tsx        places and ideas list
    BookingsPanel.tsx     hotels by date, nights with no hotel, flights
    CostsPanel.tsx        cost list: estimate low/high, actual, totals by type and by day
    ChecklistPanel.tsx    tasks with due dates
    LinkSelect.tsx        link a cost or task to a hotel, flight or place
    TripSettings.tsx      name, dates, currencies, bookings import, members, categories
    PlaceEditor.tsx       one place: category, priority, notes, links, Google details
    TripMap.tsx           Google map, pins, routes
  lib/
    store.ts              trip data in memory + Supabase writes
    itinerary.ts          day plan: hotel -> stops (and flights) -> hotel, times, warnings
    money.ts              currency conversion, cost dates, totals
    tasks.ts              checklist groups (late, no date, coming up, done)
    links.ts              links of costs and tasks
    google.ts             Places and Routes calls
    mapsLink.ts           reads pasted Google Maps links
    importTrip.ts         trip import file; bookings import into a trip that exists
 api/expand-link.ts       Vercel function: expands short Google Maps links
```
