import type { FlightProvider } from "./types";
import { mockProvider } from "./mock";
import { createAeroDataBoxProvider } from "./aerodatabox";

/**
 * Returns the configured flight-lookup provider, or null when none is configured.
 * With null, travelers enter their destination and times by hand and everything else still works.
 *
 *   FLIGHT_PROVIDER=manual       (default) no lookup, manual entry only
 *   FLIGHT_PROVIDER=mock         invented flights for local testing
 *   FLIGHT_PROVIDER=aerodatabox  real flight data, needs AERODATABOX_KEY
 */
export function getProvider(): FlightProvider | null {
  const name = (process.env.FLIGHT_PROVIDER ?? "manual").toLowerCase();

  switch (name) {
    case "manual":
      return null;
    case "mock":
      return mockProvider;
    case "aerodatabox": {
      const key = process.env.AERODATABOX_KEY;
      if (!key) throw new Error("FLIGHT_PROVIDER=aerodatabox needs AERODATABOX_KEY.");
      const via = process.env.AERODATABOX_VIA === "apimarket" ? "apimarket" : "rapidapi";
      return createAeroDataBoxProvider({ via, key });
    }
    default:
      throw new Error(`Unknown FLIGHT_PROVIDER "${name}". Use manual, mock or aerodatabox.`);
  }
}
