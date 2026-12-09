export type Leg = {
  airline: string; // IATA airline code, e.g. "6E"
  flightNumber: string; // airline code + number, e.g. "6E2345"
  flightDate: string; // YYYY-MM-DD, local departure date
  originAirport: string; // IATA
  destinationAirport: string; // IATA
  departureTime: string; // ISO 8601, UTC
  boardingTime: string; // ISO 8601, UTC. An estimate: no flight API publishes boarding times.
  arrivalTime: string; // ISO 8601, UTC
  status: string | null; // provider status text, e.g. "Expected", "EnRoute", "Arrived"
  dataSource: "api" | "manual";
};

/** One possible segment when a flight number covers more than one (multi-stop flights). */
export type Candidate = { origin: string; destination: string; departureTime: string };

export type LookupInput = {
  airline: string;
  /** Digits plus an optional suffix letter, without the airline code. */
  flightNumber: string;
  /** Local departure date, YYYY-MM-DD. */
  date: string;
  /** Departure airport hint, used to pick a segment of a multi-stop flight. */
  origin?: string;
};

export type LookupFailure = "not_found" | "ambiguous" | "cancelled" | "provider_error";

export type LookupResult =
  | { ok: true; leg: Leg }
  | { ok: false; reason: LookupFailure; message: string; candidates?: Candidate[] };

export interface FlightProvider {
  readonly name: string;
  lookup(input: LookupInput): Promise<LookupResult>;
}
