import { isKnownAirline } from "@/lib/airlines";
import { getAirport } from "@/lib/airports";
import { parseBcbp, resolveFlightDate, surnameMatches } from "@/lib/bcbp";
import type { LegRequest, Verification } from "@/lib/journey";
import { getProvider } from "./index";
import { buildManualLeg } from "./manual";
import type { Candidate, Leg } from "./types";

// Server only. Turns what a traveler entered for one flight into a verified Leg:
//   1. optionally check the boarding pass barcode (in memory, never stored)
//   2. look the flight up with the configured provider
//   3. fall back to the times the traveler typed in
//   4. refuse if the pieces disagree

const MAX_BOARDING_PASS_CHARS = 1000;
const DAY_MS = 86_400_000;
const FLIGHT_DATE_WINDOW_DAYS = 30;

export type ResolveSuccess = { ok: true; leg: Leg; verification: Verification };

export type ResolveFailure = {
  ok: false;
  status: number;
  error: string;
  legIndex: number;
  reason?: "ambiguous" | "cancelled" | "not_found" | "provider_error" | "no_lookup" | "boarding_pass";
  candidates?: Candidate[];
  needsManual?: boolean;
};

export function normalizeFlightNumber(raw: unknown, airline: string): string | null {
  if (typeof raw !== "string") return null;
  let text = raw.toUpperCase().replace(/[\s-]/g, "");
  if (text.startsWith(airline)) text = text.slice(airline.length);
  const match = /^(\d{1,4})([A-Z]?)$/.exec(text);
  if (!match || Number(match[1]) === 0) return null;
  return `${Number(match[1])}${match[2]}`;
}

export function isValidFlightDate(date: unknown, now: Date): date is string {
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const ms = Date.parse(`${date}T00:00:00Z`);
  if (Number.isNaN(ms) || new Date(ms).toISOString().slice(0, 10) !== date) return false;
  return ms >= now.getTime() - 2 * DAY_MS && ms <= now.getTime() + FLIGHT_DATE_WINDOW_DAYS * DAY_MS;
}

type PassCheck = { ok: true; origin: string; destination: string } | { ok: false; error: string };

function checkBoardingPass(raw: string, airline: string, flightNumber: string, date: string, profileName: string, now: Date): PassCheck {
  const parsed = parseBcbp(raw);
  if (!parsed.ok) return { ok: false, error: parsed.error };

  const leg = parsed.pass.legs.find(
    (l) => l.carrier === airline && l.flightNumber === flightNumber && resolveFlightDate(l.dayOfYear, now) === date,
  );
  if (!leg) {
    return { ok: false, error: `This boarding pass is not for ${airline}${flightNumber} on ${date}. Check the flight, or remove the boarding pass.` };
  }
  if (!surnameMatches(parsed.pass.surname, profileName)) {
    return { ok: false, error: "The name on this boarding pass does not match your profile name. Update your profile to match your ticket, or remove the boarding pass." };
  }
  return { ok: true, origin: leg.origin, destination: leg.destination };
}

export async function resolveLeg(
  req: LegRequest,
  ctx: { index: number; profileName: string; now?: Date },
): Promise<ResolveSuccess | ResolveFailure> {
  const now = ctx.now ?? new Date();
  const fail = (status: number, error: string, extra: Partial<ResolveFailure> = {}): ResolveFailure => ({
    ok: false,
    status,
    error,
    legIndex: ctx.index,
    ...extra,
  });

  if (!isKnownAirline(req.airline)) return fail(400, "Pick an airline for this flight.");
  const flightNumber = normalizeFlightNumber(req.flightNumber, req.airline);
  if (!flightNumber) return fail(400, "Enter the flight number, for example 2345.");
  if (!isValidFlightDate(req.date, now)) {
    return fail(400, `Pick the departure date, from yesterday up to ${FLIGHT_DATE_WINDOW_DAYS} days ahead.`);
  }
  const date = req.date;

  let hint = typeof req.origin === "string" && /^[A-Z]{3}$/.test(req.origin) ? req.origin : undefined;

  // 1. Boarding pass, if one was attached.
  let pass: { origin: string; destination: string } | null = null;
  if (req.boardingPass) {
    if (typeof req.boardingPass !== "string" || req.boardingPass.length > MAX_BOARDING_PASS_CHARS) {
      return fail(400, "That boarding pass barcode is not valid.", { reason: "boarding_pass" });
    }
    const checked = checkBoardingPass(req.boardingPass, req.airline, flightNumber, date, ctx.profileName, now);
    if (!checked.ok) return fail(422, checked.error, { reason: "boarding_pass" });
    pass = { origin: checked.origin, destination: checked.destination };
    hint = pass.origin;
  }

  // 2. Provider lookup.
  let leg: Leg | null = null;
  let lookupMessage: string | null = null;
  let lookupReason: ResolveFailure["reason"] = "no_lookup";

  const provider = getProvider();
  if (provider) {
    const result = await provider.lookup({ airline: req.airline, flightNumber, date, origin: hint });
    if (result.ok) {
      leg = result.leg;
    } else if (result.reason === "ambiguous") {
      return fail(409, result.message, { reason: "ambiguous", candidates: result.candidates });
    } else if (result.reason === "cancelled") {
      return fail(422, result.message, { reason: "cancelled" });
    } else {
      lookupMessage = result.message;
      lookupReason = result.reason;
    }
  }

  // 3. Manual fallback.
  if (!leg) {
    if (!req.manual) {
      return fail(
        422,
        lookupMessage ?? "Enter where you are flying and your departure and landing times.",
        { reason: lookupReason, needsManual: true },
      );
    }
    const origin = (pass?.origin ?? req.manual.origin ?? "").toUpperCase();
    const destination = (pass?.destination ?? req.manual.destination ?? "").toUpperCase();
    const from = getAirport(origin);
    const to = getAirport(destination);
    if (!from || !to) {
      const missing = !from ? origin || "the departure airport" : destination || "the landing airport";
      return fail(422, `We do not support ${missing} yet. Pick an airport from the list.`, { needsManual: true });
    }
    if (typeof req.manual.departureLocal !== "string" || req.manual.departureLocal.slice(0, 10) !== date) {
      return fail(422, "The departure date must match the flight date.", { needsManual: true });
    }

    const built = buildManualLeg({
      airline: req.airline,
      flightNumber,
      flightDate: date,
      origin,
      destination,
      originTimeZone: from.timeZone,
      destinationTimeZone: to.timeZone,
      departureLocal: req.manual.departureLocal,
      arrivalLocal: String(req.manual.arrivalLocal ?? ""),
    });
    if (!built.ok) return fail(422, built.error, { needsManual: true });
    leg = built.leg;
  }

  // 4. A boarding pass must agree with the flight we ended up with.
  if (pass && (leg.originAirport !== pass.origin || leg.destinationAirport !== pass.destination)) {
    return fail(
      422,
      `The boarding pass says ${pass.origin} to ${pass.destination}, but the flight is ${leg.originAirport} to ${leg.destinationAirport}.`,
      { reason: "boarding_pass" },
    );
  }

  return { ok: true, leg, verification: pass ? "boarding_pass" : "self_reported" };
}
