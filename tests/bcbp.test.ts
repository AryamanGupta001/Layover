import test from "node:test";
import assert from "node:assert/strict";
import { parseBcbp, resolveFlightDate, surnameMatches } from "../src/lib/bcbp.ts";

// Builds one leg's 37-char mandatory block plus its conditional section.
function leg(o: { from: string; to: string; carrier: string; flight: string; doy: string; conditional?: string }) {
  const conditional = o.conditional ?? "";
  const size = conditional.length.toString(16).toUpperCase().padStart(2, "0");
  return (
    "ABC123 " + // PNR, 7 chars (never returned by the parser)
    o.from +
    o.to +
    o.carrier.padEnd(3, " ") +
    o.flight + // exactly 5 chars, e.g. "0834 " or "0605A"
    o.doy +
    "Y" + // compartment
    "012A" + // seat
    "0025 " + // sequence
    "1" + // passenger status
    size +
    conditional
  );
}

function header(name: string, legs: number) {
  return `M${legs}${name.padEnd(20, " ")}E`;
}

test("parses the IATA Resolution 792 example", () => {
  const raw = "M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100";
  const result = parseBcbp(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.pass.surname, "DESMARAIS");
  assert.equal(result.pass.firstName, "LUC");
  assert.deepEqual(result.pass.legs, [
    { origin: "YUL", destination: "FRA", carrier: "AC", flightNumber: "834", dayOfYear: 326 },
  ]);
});

test("never exposes the PNR or seat", () => {
  const raw = "M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100";
  const result = parseBcbp(raw);
  assert.equal(result.ok, true);
  const json = JSON.stringify(result);
  assert.ok(!json.includes("ABC123"));
  assert.ok(!json.includes("001A"));
});

test("tolerates trailing line breaks from scanners", () => {
  const raw = "M1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100\r\n";
  assert.equal(parseBcbp(raw).ok, true);
});

test("walks past conditional sections to reach later legs", () => {
  const conditional = ">6181OO6326BAI 0000000000000"; // arbitrary airline-use text
  const raw =
    header("SHARMA/ANITA", 2) +
    leg({ from: "DEL", to: "BOM", carrier: "6E", flight: "2345 ", doy: "324", conditional }) +
    leg({ from: "BOM", to: "BLR", carrier: "AI", flight: "0605A", doy: "324" });
  const result = parseBcbp(raw);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.pass.legs.length, 2);
  assert.deepEqual(result.pass.legs[1], {
    origin: "BOM",
    destination: "BLR",
    carrier: "AI",
    flightNumber: "605A",
    dayOfYear: 324,
  });
});

test("rejects garbage and truncated input", () => {
  assert.equal(parseBcbp("").ok, false);
  assert.equal(parseBcbp("hello world").ok, false);
  assert.equal(parseBcbp("X1DESMARAIS/LUC       EABC123 YULFRAAC 0834 326J001A0025 100").ok, false);
  const raw = header("SHARMA/ANITA", 2) + leg({ from: "DEL", to: "BOM", carrier: "6E", flight: "2345 ", doy: "324" });
  assert.equal(parseBcbp(raw).ok, false, "claims two legs but only has one");
});

test("rejects invalid airport codes and dates", () => {
  const badAirport = header("SHARMA/ANITA", 1) + leg({ from: "D3L", to: "BOM", carrier: "6E", flight: "2345 ", doy: "324" });
  assert.equal(parseBcbp(badAirport).ok, false);
  const badDate = header("SHARMA/ANITA", 1) + leg({ from: "DEL", to: "BOM", carrier: "6E", flight: "2345 ", doy: "999" });
  assert.equal(parseBcbp(badDate).ok, false);
});

test("resolves the day of year to the nearest real date", () => {
  assert.equal(resolveFlightDate(324, new Date("2026-11-20T10:00:00Z")), "2026-11-20");
  // Crossing New Year: day 2 seen on Dec 30 is next January, day 364 seen on Jan 2 is last December.
  assert.equal(resolveFlightDate(2, new Date("2026-12-30T10:00:00Z")), "2027-01-02");
  assert.equal(resolveFlightDate(364, new Date("2027-01-02T10:00:00Z")), "2026-12-30");
});

test("day 366 only resolves to a leap year", () => {
  assert.equal(resolveFlightDate(366, new Date("2028-11-20T00:00:00Z")), "2028-12-31");
  assert.equal(resolveFlightDate(366, new Date("2026-06-01T00:00:00Z")), null, "2025-2027 have no day 366");
});

test("surname matching ignores case, accents, spacing and first-name differences", () => {
  assert.equal(surnameMatches("SHARMA", "Anita Sharma"), true);
  assert.equal(surnameMatches("DESMARAIS", "Luc Desmaräis"), true);
  assert.equal(surnameMatches("VAN DER BERG", "Jan van der Berg"), true);
  assert.equal(surnameMatches("SHARMA", "Anita Verma"), false);
  assert.equal(surnameMatches("", "Anita Sharma"), false);
  assert.equal(surnameMatches("A", "Anita Sharma"), false, "single letters are too weak to count");
});
