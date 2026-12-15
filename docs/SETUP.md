# Setup guide

Do these steps one time. At the end, the planner runs on Vercel, and your group signs in with Google.

```
 1. Google Cloud           2. Supabase              3. This computer        4. GitHub + Vercel
 ----------------          -----------              ----------------        ----------------
 project + billing   -->   project                  .env.local              push the code
 Maps, Places, Routes      run the SQL file         npm run dev             import into Vercel
 API key                   Google sign-in   <-----  test locally            add settings
 OAuth client  <---------- Callback URL (2a first)                          update the domain
               ----------> (client ID, secret)
                                                                            (steps 1d, 1f, 2d)
```

You need these values. Write them down as you go:

| Value | Where it comes from | Goes into |
|---|---|---|
| Maps API key | Google Cloud, step 1d | `VITE_GOOGLE_MAPS_API_KEY` |
| Map ID | Google Cloud, step 1e | `VITE_GOOGLE_MAP_ID` |
| OAuth client ID and secret | Google Cloud, step 1f | Supabase, step 2c |
| Supabase project URL | Supabase, step 2e | `VITE_SUPABASE_URL` |
| Supabase anon (publishable) key | Supabase, step 2e | `VITE_SUPABASE_ANON_KEY` |

## 1. Google Cloud

**Caution:** Google Maps costs money above the free monthly use. Do step 1b before you turn on the APIs.

### 1a. Make a project

1. Open <https://console.cloud.google.com>.
2. Make a new project, for example `trip-planner`.
3. Link a billing account to the project. Google asks for a payment card.

### 1b. Set a budget alert

1. Go to **Billing > Budgets & alerts**.
2. Make a budget for the project, for example 10 USD a month.
3. Keep the email alerts at 50%, 90% and 100%.

Note: A budget alert sends an email. It does not stop the APIs.

### 1c. Turn on the APIs

1. Go to **APIs & Services > Library**.
2. Turn on **Maps JavaScript API**.
3. Turn on **Places API (New)**. Do not use the old "Places API".
4. Turn on **Routes API**.

### 1d. Make the API key

1. Go to **APIs & Services > Credentials > Create credentials > API key**.
2. Open the new key and set **Application restrictions** to **Websites**.
3. Add `http://localhost:5173/*`.
4. Set **API restrictions** to **Restrict key**. Select Maps JavaScript API, Places API (New) and Routes API.
5. Save. Copy the key.

Note: The key is visible in the browser. That is normal for Maps keys. The website restriction stops other sites from using it.

### 1e. Make a map ID

1. Go to **Google Maps Platform > Map management > Create map ID**.
2. Set the type to **JavaScript** and **Vector**.
3. Copy the map ID.

Note: You can skip this step for a test. The app then uses `DEMO_MAP_ID`.

### 1f. Make the Google sign-in client

1. Go to **Google Auth Platform** (or **APIs & Services > OAuth consent screen**).
2. Set the app name (for example "Trip planner") and your support email.
3. Set the audience to **External**.
4. Under **Data access**, keep only the basic scopes: `email`, `profile`, `openid`.
5. Publish the app (**Audience > Publish app**). With only basic scopes, Google does not need a review.
6. Go to **Clients > Create client** and select **Web application**.
7. Add the authorized JavaScript origin `http://localhost:5173`.
8. Do step 2a now, in a new browser tab. You need the Supabase project before you can continue.
9. In Supabase, go to **Authentication > Sign In / Providers > Google**. Copy the **Callback URL**. Do not turn on the provider yet.
10. Back in Google, add that Callback URL as the authorized redirect URI. It looks like `https://abcdefghijklmnop.supabase.co/auth/v1/callback`.
11. Click **Create**. Copy the client ID and the client secret.

**Caution:** Do not type `<your-project-ref>` literally. Google refuses a URI with `<` or `>`.

Note: If you do not publish the app, only the test users that you add on the Audience page can sign in.

## 2. Supabase

### 2a. Make a project

1. Open <https://supabase.com> and sign in.
2. Make a new project, for example `trip-planner`. Select a region near you.
3. Keep the database password in a safe place.

### 2b. Make the tables

**Caution:** Run each file only one time. A second run fails, because the tables exist.

1. Open **SQL Editor** in the project.
2. Paste all of `supabase/migrations/0001_core.sql`.
3. Click **Run**. The result must be "Success. No rows returned".
4. Click **New query**. Paste all of `supabase/migrations/0002_bookings.sql`.
5. Click **Run**. The result must be "Success. No rows returned".

### 2c. Turn on Google sign-in

1. Go to **Authentication > Sign In / Providers > Google**.
2. Turn it on.
3. Paste the client ID and the client secret from step 1f.
4. Make sure that the **Callback URL** is the same as the redirect URI in step 1f, item 10.
5. Save.

### 2d. Set the allowed addresses

1. Go to **Authentication > URL Configuration**. It is in the **Configuration** group of the left menu. You can also open `https://supabase.com/dashboard/project/<your-project-ref>/auth/url-configuration`, with `<your-project-ref>` replaced by the first part of your project URL.
2. Set **Site URL** to `http://localhost:5173`. You change it in step 4d.
3. Add `http://localhost:5173/**` to **Redirect URLs**.

### 2e. Copy the keys

1. Click the gear icon (**Project Settings**) at the bottom of the left icon bar.
2. Copy the project URL. It is `https://<your-project-ref>.supabase.co`, and **Data API** also shows it.
3. Open **API Keys**. Copy the **publishable** key (`sb_publishable_…`), or the legacy **anon** key (`eyJ…`).

Direct addresses: `https://supabase.com/dashboard/project/<your-project-ref>/settings/api-keys` and `…/settings/api`.

**Caution:** Do not copy the **secret** key (`sb_secret_…`) or the `service_role` key into the app. These keys skip all access rules.

## 3. Run on this computer

1. Copy `.env.example` to `.env.local` in `c:\Users\anguyen\Planner`.
2. Put your values into `.env.local`.
3. Run `npm install`.
4. Run `npm run dev`.
5. Open <http://localhost:5173> and sign in with Google.

Note: `.env.local` is not sent to GitHub. Git ignores it.

## 4. GitHub and Vercel

### 4a. Push the code

1. On GitHub, make a new **private** repository with no files, for example `trip-planner`.
2. In `c:\Users\anguyen\Planner`, run the lines below. Skip the `git add` and `git commit` lines if `git log` already shows a commit.

   ```
   git add -A
   git commit -m "First version"
   git remote add origin https://github.com/<your-user>/trip-planner.git
   git push -u origin main
   ```

### 4b. Import into Vercel

1. Open <https://vercel.com> and sign in with GitHub.
2. Click **Add New > Project** and import the repository.
3. Keep the framework **Vite**.
4. Under **Environment Variables**, add the four values from `.env.local`.
5. Click **Deploy**.
6. Go to **Settings > Domains**. Copy the production address, for example `https://trip-planner-abc.vercel.app`. Use this address in steps 4c and 4d, and give it to your group.

Note: Each deployment also has its own address with a random part, for example `trip-planner-52wir2vm9-team.vercel.app`. Do not use that address. It shows only one old build.

Note: The app reads the `VITE_` values when Vercel builds it. If you add or change a value later, click **Redeploy**. Set the values as plain (config) values, not as secrets. They are visible in the browser in any case.

### 4c. Add the Vercel address to Google

1. In the API key (step 1d), add `https://<your-vercel-address>/*` to the websites.
2. In the OAuth client (step 1f), add `https://<your-vercel-address>` to the JavaScript origins.

### 4d. Add the Vercel address to Supabase

1. In **Authentication > URL Configuration**, set **Site URL** to `https://<your-vercel-address>`.
2. Add `https://<your-vercel-address>/**` to **Redirect URLs**. Keep the localhost line.

## 5. Import the Japan trip

1. Open the app and sign in.
2. Click **Import a trip file**.
3. Select `data/taiwan-japan-2027.json`.
4. Click **Import**. The app finds each place on Google. This takes about one minute.
5. Read the list of places that Google did not find. Add them by hand.

Note: The import makes a new trip each time. If you import two times, delete the extra trip in the **Trip** tab.

## 6. Invite your group

1. Open the trip and go to the **Trip** tab.
2. Under **Members**, type the Google account email of each person and click **Invite**.
3. Send them the address of the app. They sign in with that Google account.

## 7. Updates

Some updates of the app need a change to the database. Do the database change first, then push the code.

| Update | Database change |
|---|---|
| Phase 2: flights, costs, checklist | Run `supabase/migrations/0002_bookings.sql` one time (step 2b, items 4–5) |

If you push the code first, the app shows "The database needs the phase 2 update" until you run the file.
