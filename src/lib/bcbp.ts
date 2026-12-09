// Parser for the IATA Bar Coded Boarding Pass (BCBP, Resolution 792) mandatory fields.
//
// Deliberately dependency-free so it runs in the browser, on the server and in tests.
// Deliberately minimal: it reads route, flight, date and passenger name. It does NOT
// return the PNR, seat or ticket data, so nothing sensitive can leak out of this module.
//
// Important: BCBP barcodes are not signed. A well-formed barcode proves the text is
// formatted like a boarding pass, not that an airline issued it. Treat the result as a
// consistency check, never as authentication.

export type BoardingPassLeg = {
  origin: string; // IATA airport
  destination: string; // IATA airport
  carrier: string; // IATA airline code, 2 or 3 chars
  flightNumber: string; // digits without leading zeros, plus an optional suffix letter
  dayOfYear: number; // 1..366, the barcode carries no year
};

export type BoardingPass = {
  surname: string;
  firstName: string;
  legs: BoardingPassLeg[];
};

export type BcbpResult = { ok: true; pass: BoardingPass } | { ok: false; error: string };

const HEADER_LENGTH = 23; // format code, leg count, name (20), e-ticket indicator
const MANDATORY_LENGTH = 37; // per-leg mandatory section
const MAX_LEGS = 9;

const IATA_AIRPORT = /^[A-Z]{3}$/;
const CARRIER = /^[A-Z0-9]{2}[A-Z0-9 ]$/;
const FLIGHT_NUMBER = /^(\d{1,4})([A-Z]?)$/;

export function parseBcbp(input: string): BcbpResult {
  // Scanners and copy-paste add stray line breaks at the ends. Fields inside are space-padded, so never trim those.
  const raw = input.replace(/^[\r\n]+|[\r\n]+$/g, "");

  if (raw.length < HEADER_LENGTH + MANDATORY_LENGTH) return fail("That does not look like a boarding pass barcode.");
  if (raw[0] !== "M") return fail("Unsupported barcode format. Expected an IATA boarding pass.");

  const legCount = Number(raw[1]);
  if (!Number.isInteger(legCount) || legCount < 1 || legCount > MAX_LEGS) {
    return fail("The barcode has an invalid number of flights.");
  }

  const nameField = raw.slice(2, 22);
  const slash = nameField.indexOf("/");
  const surname = (slash === -1 ? nameField : nameField.slice(0, slash)).trim();
  const firstName = (slash === -1 ? "" : nameField.slice(slash + 1)).trim();
  if (!surname) return fail("The barcode has no passenger name.");

  const legs: BoardingPassLeg[] = [];
  let pos = HEADER_LENGTH;

  for (let i = 0; i < legCount; i++) {
    const block = raw.slice(pos, pos + MANDATORY_LENGTH);
    if (block.length < MANDATORY_LENGTH) return fail("The barcode is cut off. Try scanning again.");

    // Offsets inside the 37-char mandatory block: pnr 0-7, from 7-10, to 10-13, carrier 13-16,
    // flight 16-21, date 21-24, compartment 24, seat 25-29, sequence 29-34, status 34, var size 35-37.
    const origin = block.slice(7, 10);
    const destination = block.slice(10, 13);
    const carrier = block.slice(13, 16);
    const flightRaw = block.slice(16, 21).trim();
    const dayOfYear = Number(block.slice(21, 24));
    const varSize = parseInt(block.slice(35, 37), 16);

    if (!IATA_AIRPORT.test(origin) || !IATA_AIRPORT.test(destination)) {
      return fail(`Flight ${i + 1} has an invalid airport code.`);
    }
    if (!CARRIER.test(carrier)) return fail(`Flight ${i + 1} has an invalid airline code.`);
    const flightMatch = FLIGHT_NUMBER.exec(flightRaw);
    if (!flightMatch) return fail(`Flight ${i + 1} has an invalid flight number.`);
    if (!Number.isInteger(dayOfYear) || dayOfYear < 1 || dayOfYear > 366) {
      return fail(`Flight ${i + 1} has an invalid date.`);
    }
    if (Number.isNaN(varSize)) return fail("The barcode is malformed.");

    legs.push({
      origin,
      destination,
      carrier: carrier.trim(),
      flightNumber: `${Number(flightMatch[1])}${flightMatch[2]}`,
      dayOfYear,
    });

    pos += MANDATORY_LENGTH + varSize; // skip the conditional section to reach the next leg
  }

  return { ok: true, pass: { surname, firstName, legs } };
}

/**
 * Boarding passes carry only the day of the year. Pick the year that puts the date
 * closest to `now`, which is right for passes issued within a few months of travel.
 * Returns YYYY-MM-DD, or null for day 366 in a year with no such day.
 */
export function resolveFlightDate(dayOfYear: number, now: Date = new Date()): string | null {
  let best: { date: Date; distance: number } | null = null;

  for (const year of [now.getUTCFullYear() - 1, now.getUTCFullYear(), now.getUTCFullYear() + 1]) {
    const date = new Date(Date.UTC(year, 0, dayOfYear));
    if (date.getUTCFullYear() !== year) continue; // day 366 rolled into the next year
    const distance = Math.abs(date.getTime() - now.getTime());
    if (!best || distance < best.distance) best = { date, distance };
  }
  return best ? best.date.toISOString().slice(0, 10) : null;
}

function lettersOnly(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
}

/**
 * Does the profile name contain the boarding pass surname? Surname only, because first names
 * on passes are often shortened or carry titles. Barcode names are cut at 20 characters, so a
 * truncated surname still matches by prefix.
 */
export function surnameMatches(passSurname: string, profileName: string): boolean {
  const surname = lettersOnly(passSurname);
  const profile = lettersOnly(profileName);
  if (surname.length < 2 || profile.length === 0) return false;
  return profile.includes(surname);
}

function fail(error: string): BcbpResult {
  return { ok: false, error };
}
