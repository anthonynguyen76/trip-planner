# Trip planner

A group trip planner. Members sign in with Google, add places, put them into a day-by-day itinerary, and see each day on a Google map with real routes.

- Plan and decisions: [docs/PLAN.md](docs/PLAN.md)
- Setup (Google Cloud, Supabase, Vercel): [docs/SETUP.md](docs/SETUP.md)
- Database schema: [supabase/migrations/0001_core.sql](supabase/migrations/0001_core.sql)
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
    HotelsPanel.tsx       hotels by date, nights with no hotel
    TripSettings.tsx      name, dates, members, categories
    PlaceEditor.tsx       one place: category, priority, notes, links, Google details
    TripMap.tsx           Google map, pins, routes
  lib/
    store.ts              trip data in memory + Supabase writes
    itinerary.ts          day plan: hotel -> stops -> hotel, times, warnings
    google.ts             Places and Routes calls
    mapsLink.ts           reads pasted Google Maps links
    importTrip.ts         trip import file
 api/expand-link.ts       Vercel function: expands short Google Maps links
```
