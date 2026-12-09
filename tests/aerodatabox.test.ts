import test from "node:test";
import assert from "node:assert/strict";
import { createAeroDataBoxProvider, parseAeroDataBoxFlights, parseApiTime } from "../src/lib/flights/aerodatabox.ts";

// The fixtures follow AeroDataBox's published contract as recalled. They have NOT been checked
// against a live response. `npm run check-flight` does that with a real key.
const input = { airline: "6E", flightNumber: "2345", date: "2026-11-21" };

const flight = (over: Record<string, unknown> = {}) => ({
  number: "6E 2345",
  status: "Expected",
  departure: {
    airport: { iata: "DEL", timeZone: "Asia/Kolkata" },
    scheduledTime: { utc: "2026-11-21 04:30Z", local: "2026-11-21 10:00+05:30" },
  },
  arrival: {
    airport: { iata: "BLR", timeZone: "Asia/Kolkata" },
    scheduledTime: { utc: "2026-11-21 07:15Z", local: "2026-11-21 12:45+05:30" },
  },
  ...over,
});

test("parses a single flight and estimates boarding 40 minutes before departure", () => {
  const result = parseAeroDataBoxFlights([flight()], input);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.leg.flightNumber, "6E2345");
  assert.equal(result.leg.originAirport, "DEL");
  assert.equal(result.leg.destinationAirport, "BLR");
  assert.equal(result.leg.departureTime, "2026-11-21T04:30:00.000Z");
  assert.equal(result.leg.boardingTime, "2026-11-21T03:50:00.000Z");
  assert.equal(result.leg.arrivalTime, "2026-11-21T07:15:00.000Z");
  assert.equal(result.leg.dataSource, "api");
});

test("prefers revised and runway times over the schedule so delays show up", () => {
  const delayed = flight({
    arrival: {
      airport: { iata: "BLR" },
      scheduledTime: { utc: "2026-11-21 07:15Z" },
      revisedTime: { utc: "2026-11-21 08:05Z" },
    },
  });
  const revised = parseAeroDataBoxFlights([delayed], input);
  assert.equal(revised.ok && revised.leg.arrivalTime, "2026-11-21T08:05:00.000Z");

  const landed = flight({
    arrival: {
      airport: { iata: "BLR" },
      scheduledTime: { utc: "2026-11-21 07:15Z" },
      revisedTime: { utc: "2026-11-21 08:05Z" },
      runwayTime: { utc: "2026-11-21 07:58Z" },
    },
  });
  const actual = parseAeroDataBoxFlights([landed], input);
  assert.equal(actual.ok && actual.leg.arrivalTime, "2026-11-21T07:58:00.000Z");
});

test("falls back to local time with an offset, and to older flat field names", () => {
  const localOnly = flight({
    departure: { airport: { iata: "DEL" }, scheduledTime: { local: "2026-11-21 10:00+05:30" } },
  });
  const a = parseAeroDataBoxFlights([localOnly], input);
  assert.equal(a.ok && a.leg.departureTime, "2026-11-21T04:30:00.000Z");

  const flat = flight({
    departure: { airport: { iata: "DEL" }, scheduledTimeUtc: "2026-11-21 04:30Z" },
    arrival: { airport: { iata: "BLR" }, scheduledTimeUtc: "2026-11-21 07:15Z" },
  });
  const b = parseAeroDataBoxFlights([flat], input);
  assert.equal(b.ok && b.leg.arrivalTime, "2026-11-21T07:15:00.000Z");
});

test("asks which segment when a flight number has several", () => {
  const second = flight({
    departure: { airport: { iata: "BOM" }, scheduledTime: { utc: "2026-11-21 08:30Z" } },
    arrival: { airport: { iata: "BLR" }, scheduledTime: { utc: "2026-11-21 10:10Z" } },
  });
  const result = parseAeroDataBoxFlights([second, flight()], input);
  assert.equal(result.ok, false);
  if (result.ok) return;
  assert.equal(result.reason, "ambiguous");
  assert.deepEqual(
    result.candidates?.map((c) => `${c.origin}-${c.destination}`),
    ["DEL-BLR", "BOM-BLR"], // sorted by departure time
  );
});

test("an origin hint picks the right segment", () => {
  const second = flight({
    departure: { airport: { iata: "BOM" }, scheduledTime: { utc: "2026-11-21 08:30Z" } },
    arrival: { airport: { iata: "BLR" }, scheduledTime: { utc: "2026-11-21 10:10Z" } },
  });
  const hit = parseAeroDataBoxFlights([flight(), second], { ...input, origin: "BOM" });
  assert.equal(hit.ok && hit.leg.originAirport, "BOM");

  const miss = parseAeroDataBoxFlights([flight()], { ...input, origin: "HYD" });
  assert.equal(miss.ok, false);
  assert.equal(!miss.ok && miss.reason, "not_found");
});

test("reports cancelled flights and unusable data", () => {
  const cancelled = parseAeroDataBoxFlights([flight({ status: "Canceled" })], input);
  assert.equal(!cancelled.ok && cancelled.reason, "cancelled");

  assert.equal(!parseAeroDataBoxFlights([], input).ok && true, true);
  assert.equal(parseAeroDataBoxFlights("nonsense", input).ok, false);
  assert.equal(parseAeroDataBoxFlights([{ departure: {}, arrival: {} }], input).ok, false);
});

test("parseApiTime requires an explicit offset", () => {
  assert.equal(parseApiTime("2026-11-21 04:30Z"), "2026-11-21T04:30:00.000Z");
  assert.equal(parseApiTime("2026-11-21 10:00+05:30"), "2026-11-21T04:30:00.000Z");
  assert.equal(parseApiTime("2026-11-21 10:00+0530"), "2026-11-21T04:30:00.000Z");
  assert.equal(parseApiTime("2026-11-21 10:00"), null, "no offset means we would be guessing the zone");
  assert.equal(parseApiTime(undefined), null);
});

test("sends the right request for each access route and maps HTTP errors", async () => {
  const seen: { url: string; headers: Record<string, string> }[] = [];
  const respond = (status: number, body: unknown) =>
    (async (url: string | URL | Request, init?: RequestInit) => {
      seen.push({ url: String(url), headers: init?.headers as Record<string, string> });
      // A 204 response must have no body, or the Response constructor throws.
      return new Response(body === null ? null : JSON.stringify(body), { status });
    }) as typeof fetch;

  const rapid = createAeroDataBoxProvider({ via: "rapidapi", key: "k1", fetchImpl: respond(200, [flight()]) });
  const ok = await rapid.lookup(input);
  assert.equal(ok.ok, true);
  assert.equal(seen[0].url, "https://aerodatabox.p.rapidapi.com/flights/number/6E2345/2026-11-21?dateLocalRole=Departure");
  assert.equal(seen[0].headers["x-rapidapi-key"], "k1");

  const market = createAeroDataBoxProvider({ via: "apimarket", key: "k2", fetchImpl: respond(200, [flight()]) });
  await market.lookup(input);
  assert.equal(
    seen[1].url,
    "https://prod.api.market/api/v1/aedbx/aerodatabox/flights/number/6E2345/2026-11-21?dateLocalRole=Departure",
  );
  assert.equal(seen[1].headers["x-api-market-key"], "k2");

  const empty = await createAeroDataBoxProvider({ via: "rapidapi", key: "k", fetchImpl: respond(204, null) }).lookup(input);
  assert.equal(!empty.ok && empty.reason, "not_found");

  const limited = await createAeroDataBoxProvider({ via: "rapidapi", key: "k", fetchImpl: respond(429, {}) }).lookup(input);
  assert.equal(!limited.ok && limited.reason, "provider_error");

  const denied = await createAeroDataBoxProvider({ via: "rapidapi", key: "bad", fetchImpl: respond(403, {}) }).lookup(input);
  assert.equal(!denied.ok && denied.reason, "provider_error");
  assert.ok(!(!denied.ok && denied.message.includes("bad")), "never echoes the key");
});

test("a network failure becomes a provider error, not a crash", async () => {
  const boom = (async () => {
    throw new TypeError("fetch failed");
  }) as unknown as typeof fetch;
  const result = await createAeroDataBoxProvider({ via: "rapidapi", key: "k", fetchImpl: boom }).lookup(input);
  assert.equal(!result.ok && result.reason, "provider_error");
});
