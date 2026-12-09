// Checks the AeroDataBox adapter against the live API with YOUR key, so you can confirm the
// response parsing before relying on it.
//
//   AERODATABOX_KEY=your-key node --experimental-strip-types scripts/check-flight.ts 6E 2345 2026-11-21
//   AERODATABOX_VIA=apimarket ...   (default is rapidapi)
//
// Each run costs API units. Use a real flight that operates on the date you pass.

import { createAeroDataBoxProvider } from "../src/lib/flights/aerodatabox.ts";

const [airline, flightNumber, date, origin] = process.argv.slice(2);
const key = process.env.AERODATABOX_KEY;

if (!key || !airline || !flightNumber || !date) {
  console.error("Usage: AERODATABOX_KEY=... node --experimental-strip-types scripts/check-flight.ts <airline> <number> <YYYY-MM-DD> [origin]");
  process.exit(1);
}

const provider = createAeroDataBoxProvider({
  via: process.env.AERODATABOX_VIA === "apimarket" ? "apimarket" : "rapidapi",
  key,
});

const result = await provider.lookup({ airline, flightNumber, date, origin });
console.log(JSON.stringify(result, null, 2));
process.exit(result.ok ? 0 : 2);
