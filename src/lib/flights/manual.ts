// Manual entry: when no flight API is configured, or it cannot find the flight, travelers give
// the airports and the local departure and landing times printed on their ticket.
// Local times are converted with the airports' time zones, so they are exact across DST changes.
//
// This file has no runtime imports on purpose, so it can be unit tested without a build.

import type { Leg } from "./types";

// Same value as src/lib/flights/aerodatabox.ts.
const BOARDING_LEAD_MS = 40 * 60_000;
const MAX_FLIGHT_MS = 22 * 3_600_000; // the longest scheduled flights are under 19 hours

function offsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs));
  const part = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  const asIfUtc = Date.UTC(part("year"), part("month") - 1, part("day"), part("hour"), part("minute"), part("second"));
  return asIfUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Converts "YYYY-MM-DDTHH:mm" in an IANA time zone to a UTC Date. Returns null for invalid input. */
export function zonedTimeToUtc(local: string, timeZone: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);

  const naive = Date.UTC(year, month - 1, day, hour, minute);
  const check = new Date(naive);
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day ||
    check.getUTCHours() !== hour
  ) {
    return null; // impossible date such as Feb 30 or 25:00
  }

  try {
    let utc = naive - offsetMs(naive, timeZone);
    utc = naive - offsetMs(utc, timeZone); // second pass settles times next to a DST change
    return new Date(utc);
  } catch {
    return null; // unknown time zone
  }
}

export type ManualLegInput = {
  airline: string;
  flightNumber: string; // digits plus optional suffix, without the airline code
  flightDate: string; // YYYY-MM-DD
  origin: string;
  destination: string;
  originTimeZone: string;
  destinationTimeZone: string;
  departureLocal: string; // YYYY-MM-DDTHH:mm in the origin's time zone
  arrivalLocal: string; // YYYY-MM-DDTHH:mm in the destination's time zone
};

export type ManualLegResult = { ok: true; leg: Leg } | { ok: false; error: string };

export function buildManualLeg(input: ManualLegInput): ManualLegResult {
  if (input.origin === input.destination) return { ok: false, error: "Departure and landing airports must differ." };

  const departure = zonedTimeToUtc(input.departureLocal, input.originTimeZone);
  const arrival = zonedTimeToUtc(input.arrivalLocal, input.destinationTimeZone);
  if (!departure) return { ok: false, error: "Check the departure date and time." };
  if (!arrival) return { ok: false, error: "Check the landing date and time." };

  const duration = arrival.getTime() - departure.getTime();
  if (duration <= 0) return { ok: false, error: "The landing time must be after departure. Use each airport's local time." };
  if (duration > MAX_FLIGHT_MS) return { ok: false, error: "That flight would be longer than 22 hours. Check the times." };

  return {
    ok: true,
    leg: {
      airline: input.airline,
      flightNumber: `${input.airline}${input.flightNumber}`,
      flightDate: input.flightDate,
      originAirport: input.origin,
      destinationAirport: input.destination,
      departureTime: departure.toISOString(),
      boardingTime: new Date(departure.getTime() - BOARDING_LEAD_MS).toISOString(),
      arrivalTime: arrival.toISOString(),
      status: null,
      dataSource: "manual",
    },
  };
}
