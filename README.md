# Layover

Meet the strangers landing at your airport at the same time. Enter your flight, get pooled with travelers finishing
their trip at the same airport in the same landing window, then chat, share a ride, or network.

Stack: Next.js 14 (App Router), TypeScript, Supabase (email OTP auth, Postgres, row level security, realtime).
Needs Node 22.6 or newer (the tests run TypeScript directly).

## Setup

1. Create a Supabase project.
2. In the SQL editor, run `supabase/schema.sql`, then `supabase/migrations/0002_flight_verification.sql`.
3. Auth: enable the Email provider. In Authentication > Email Templates (Magic Link), include `{{ .Token }}` so the
   email carries the 6-digit code. The login page asks for the code, not a link.
4. Copy `.env.example` to `.env.local` and fill in the Supabase URL, anon key and service role key.
5. `npm install`, then `npm run dev`. Run `npm test` for the unit tests.

With the default `FLIGHT_PROVIDER=manual` the whole product works with no flight API.

## How it works

- Login: email, then a one-time code, then `/profile` (name, what you do, who you are, hometown, city, languages, interests).
- Journey (`/journey/new`): choose connecting or not, then airline, flight number and departure date for each flight.
  Each flight is resolved in this order:
  1. optional boarding pass check (see below)
  2. flight lookup through the configured provider (real times and delays)
  3. manual fallback: the traveler enters the airports and the local departure and landing times
- Pool: the journey's final airport plus its scheduled landing time, bucketed into 2-hour windows (`src/lib/pools.ts`).
  Same bucket means same pool. The pool does not change if a flight is later delayed.
- Pool page: member profiles with a verification badge, live chat, report and block, and a status clock
  (boarding expected, departure, in the air, about to land, landed, cancelled).
  Delays are refreshed when you open the page, at most every 15 minutes per flight.

## Real flight data

Set `FLIGHT_PROVIDER=aerodatabox` and `AERODATABOX_KEY` (see `.env.example`). The adapter is `src/lib/flights/aerodatabox.ts`.

- The endpoint and the RapidAPI and API.Market access routes come from AeroDataBox's public documentation.
- The exact response field names could not be checked against a live response when this was written. Before relying on
  it, run `AERODATABOX_KEY=... npm run check-flight -- 6E 2345 2026-12-20` with a real flight and read the output.
- The free Basic tier (400 units a month) does not allow commercial use. A public product needs a paid plan.
- Flight APIs do not publish boarding times. Boarding is estimated as 40 minutes before departure and labelled as such.
- No flight is looked up by PNR. A PNR plus last name is a key to someone's booking, so Layover never asks for it.

To add another provider, implement `FlightProvider` (`src/lib/flights/types.ts`) and register it in
`src/lib/flights/index.ts`.

## Boarding pass check

Travelers can scan, upload a photo of, or paste the barcode on their boarding pass. It fills in the flight and earns a
"Boarding pass checked" badge when the pass matches the flight and the surname matches the profile name.

- The barcode is parsed in memory (`src/lib/bcbp.ts`). Only the route, flight, date and surname are read. The PNR,
  seat and ticket data are never read, returned or stored.
- Boarding pass barcodes are not signed. The badge means "consistent with a real boarding pass", not "issued by the
  airline" and not "this person's identity is confirmed". Someone could craft a barcode.
- Camera and photo scanning use the browser's `BarcodeDetector`: Chrome and Edge, where the platform supports PDF417.
  Safari does not have it, so iPhone users paste the barcode text or enter details by hand. Adding a barcode library
  such as zxing-wasm would cover Safari.

## Safety

Report and block are on every member card. Blocking hides both people's profiles and messages from each other.
Reports are write-only for users: review them in the Supabase dashboard (`reports` table). Each person can add at most
5 journeys a day. Before a public launch also add moderation tooling, a way to delete an account, and a clear privacy policy.

## Known limitations

- Fixed 2-hour pool buckets: flights landing minutes apart across a boundary end up in different pools.
- Manual entry only supports the airports in `src/lib/airports.ts` (about 85). Add a line for more. Airports found
  through the API work without being listed.
- Only the airlines in `src/lib/airlines.ts` are offered.
- Self-reported flights can be false. Anyone can claim any flight, which is why the badge and report and block exist.
- Email OTP only. Mobile OTP needs an SMS provider.
- Not run here: dependencies could not be installed in the environment this was written in. The 23 unit tests pass and the
  whole app typechecks against stand-in type stubs, but `npm install`, `npm run build` and a run against a real
  Supabase project have not been done.
