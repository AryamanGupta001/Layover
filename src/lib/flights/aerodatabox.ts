// Adapter for AeroDataBox "flight status by number and date":
//   GET /flights/number/{flightNumber}/{YYYY-MM-DD}?dateLocalRole=Departure
// It returns a list of flights (more than one when a flight number has several segments).
//
// Verified from AeroDataBox's public docs and pricing page: the endpoint and date format, the
// RapidAPI and API.Market access routes, and the x-api-market-key header.
// NOT verified against a live response: the exact field names parsed below. They follow the
// published contract as best recalled, and the parser accepts the older flat names too.
// Run `npm run check-flight` with your own key to confirm before relying on it.
//
// Licensing note: AeroDataBox's free Basic tier (400 units a month) does not allow commercial
// use. A public product needs a paid plan.
//
// This file has no runtime imports on purpose, so it can be unit tested without a build.

import type { Candidate, FlightProvider, Leg, LookupInput, LookupResult } from "./types";

export type AeroDataBoxVia = "rapidapi" | "apimarket";

export type AeroDataBoxConfig = {
  via: AeroDataBoxVia;
  key: string;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
};

const ENDPOINTS: Record<AeroDataBoxVia, { base: string; headers: (key: string) => Record<string, string> }> = {
  rapidapi: {
    base: "https://aerodatabox.p.rapidapi.com",
    headers: (key) => ({ "x-rapidapi-key": key, "x-rapidapi-host": "aerodatabox.p.rapidapi.com" }),
  },
  apimarket: {
    base: "https://prod.api.market/api/v1/aedbx/aerodatabox",
    headers: (key) => ({ "x-api-market-key": key }),
  },
};

// Same value as src/lib/flights/manual.ts. Airlines typically start boarding 35 to 45 minutes before departure.
const BOARDING_LEAD_MS = 40 * 60_000;

export function createAeroDataBoxProvider(config: AeroDataBoxConfig): FlightProvider {
  const endpoint = ENDPOINTS[config.via];
  const doFetch = config.fetchImpl ?? fetch;
  const timeoutMs = config.timeoutMs ?? 8000;

  return {
    name: "aerodatabox",

    async lookup(input: LookupInput): Promise<LookupResult> {
      const flight = encodeURIComponent(`${input.airline}${input.flightNumber}`);
      const url = `${endpoint.base}/flights/number/${flight}/${input.date}?dateLocalRole=Departure`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      try {
        const res = await doFetch(url, {
          headers: { Accept: "application/json", ...endpoint.headers(config.key) },
          signal: controller.signal,
        });

        if (res.status === 204 || res.status === 404) {
          return { ok: false, reason: "not_found", message: "We could not find that flight on that date." };
        }
        if (res.status === 429) {
          return { ok: false, reason: "provider_error", message: "Flight lookup is busy. Please try again in a minute." };
        }
        if (!res.ok) {
          // 401 and 403 mean a bad key or plan. Keep the details server side and show a generic message.
          console.error(`aerodatabox: HTTP ${res.status}`);
          return { ok: false, reason: "provider_error", message: "Flight lookup is temporarily unavailable." };
        }
        return parseAeroDataBoxFlights(await res.json(), input);
      } catch (error) {
        console.error("aerodatabox: request failed", error instanceof Error ? error.name : error);
        return { ok: false, reason: "provider_error", message: "Flight lookup is temporarily unavailable." };
      } finally {
        clearTimeout(timer);
      }
    },
  };
}

type Json = Record<string, unknown>;

const isObject = (value: unknown): value is Json => typeof value === "object" && value !== null && !Array.isArray(value);

export function parseAeroDataBoxFlights(json: unknown, input: LookupInput): LookupResult {
  const items: unknown[] = Array.isArray(json) ? json : isObject(json) ? [json] : [];
  let legs = items.map((item) => toLeg(item, input)).filter((leg): leg is Leg => leg !== null);

  const notFound: LookupResult = { ok: false, reason: "not_found", message: "We could not find that flight on that date." };
  if (legs.length === 0) return notFound;

  if (input.origin) {
    legs = legs.filter((leg) => leg.originAirport === input.origin);
    if (legs.length === 0) {
      return { ok: false, reason: "not_found", message: `That flight does not depart from ${input.origin} on that date.` };
    }
  }

  if (legs.length > 1) {
    const candidates: Candidate[] = legs
      .map((leg) => ({ origin: leg.originAirport, destination: leg.destinationAirport, departureTime: leg.departureTime }))
      .sort((a, b) => a.departureTime.localeCompare(b.departureTime));
    return {
      ok: false,
      reason: "ambiguous",
      message: "That flight number has more than one segment. Pick the one you are on.",
      candidates,
    };
  }

  const leg = legs[0];
  if (leg.status && /^cancel/i.test(leg.status)) {
    return { ok: false, reason: "cancelled", message: "That flight is listed as cancelled." };
  }
  return { ok: true, leg };
}

function toLeg(item: unknown, input: LookupInput): Leg | null {
  if (!isObject(item) || !isObject(item.departure) || !isObject(item.arrival)) return null;
  const departure = item.departure;
  const arrival = item.arrival;

  const origin = airportCode(departure);
  const destination = airportCode(arrival);
  const departureTime = pickTime(departure);
  const arrivalTime = pickTime(arrival);
  if (!origin || !destination || !departureTime || !arrivalTime) return null;

  return {
    airline: input.airline,
    flightNumber: `${input.airline}${input.flightNumber}`,
    flightDate: input.date,
    originAirport: origin,
    destinationAirport: destination,
    departureTime,
    boardingTime: new Date(new Date(departureTime).getTime() - BOARDING_LEAD_MS).toISOString(),
    arrivalTime,
    status: typeof item.status === "string" ? item.status : null,
    dataSource: "api",
  };
}

function airportCode(movement: Json): string | null {
  const airport = movement.airport;
  const code = isObject(airport) && typeof airport.iata === "string" ? airport.iata.trim().toUpperCase() : "";
  return /^[A-Z]{3}$/.test(code) ? code : null;
}

// Best known time first: actual or estimated runway time, then the airline's revision,
// then the provider's prediction, then the schedule.
const TIME_FIELDS = ["runwayTime", "revisedTime", "predictedTime", "scheduledTime"] as const;

function pickTime(movement: Json): string | null {
  for (const field of TIME_FIELDS) {
    const value = movement[field];
    const candidates: unknown[] = isObject(value)
      ? [value.utc, value.local]
      : [value, movement[`${field}Utc`], movement[`${field}Local`]]; // older flat names
    for (const candidate of candidates) {
      const iso = parseApiTime(candidate);
      if (iso) return iso;
    }
  }
  return null;
}

/** Accepts "2026-11-20 10:25Z" and "2026-11-20 15:55+05:30". Rejects strings without an explicit offset. */
export function parseApiTime(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim().replace(" ", "T").replace(/([+-]\d{2})(\d{2})$/, "$1:$2");
  if (!/(Z|[+-]\d{2}:\d{2})$/.test(text)) return null;
  const ms = Date.parse(text);
  return Number.isNaN(ms) ? null : new Date(ms).toISOString();
}
