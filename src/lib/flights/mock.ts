import type { FlightProvider, LookupInput, LookupResult } from "./types";

// Development only. Invents a stable flight from the flight number and date: the same flight
// number on the same date always gives the same route and times, so two test accounts that enter
// the same flight land in the same pool.
const ROUTES = [
  { from: "DEL", to: "BLR", hours: 2.75 },
  { from: "BOM", to: "BLR", hours: 1.75 },
  { from: "HYD", to: "BLR", hours: 1.25 },
  { from: "DXB", to: "BOM", hours: 3.5 },
  { from: "SIN", to: "DEL", hours: 5.5 },
  { from: "LHR", to: "DEL", hours: 9 },
];

const HOUR_MS = 3_600_000;

function checksum(text: string): number {
  let sum = 0;
  for (const ch of text) sum = (sum * 31 + ch.charCodeAt(0)) % 100_003;
  return sum;
}

export const mockProvider: FlightProvider = {
  name: "mock",

  async lookup(input: LookupInput): Promise<LookupResult> {
    const seed = checksum(`${input.airline}${input.flightNumber}`);
    const route = ROUTES[seed % ROUTES.length];
    const departure = Date.parse(`${input.date}T00:00:00Z`) + (2 + (seed % 18)) * HOUR_MS;
    const arrival = departure + Math.round(route.hours * HOUR_MS);

    if (input.origin && input.origin !== route.from) {
      return { ok: false, reason: "not_found", message: `That flight does not depart from ${input.origin} on that date.` };
    }

    return {
      ok: true,
      leg: {
        airline: input.airline,
        flightNumber: `${input.airline}${input.flightNumber}`,
        flightDate: input.date,
        originAirport: route.from,
        destinationAirport: route.to,
        departureTime: new Date(departure).toISOString(),
        boardingTime: new Date(departure - 40 * 60_000).toISOString(),
        arrivalTime: new Date(arrival).toISOString(),
        status: "Expected",
        dataSource: "api",
      },
    };
  },
};
