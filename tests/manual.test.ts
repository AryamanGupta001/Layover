import test from "node:test";
import assert from "node:assert/strict";
import { buildManualLeg, zonedTimeToUtc } from "../src/lib/flights/manual.ts";

test("converts local times using the airport's time zone", () => {
  assert.equal(zonedTimeToUtc("2026-11-21T10:30", "Asia/Kolkata")?.toISOString(), "2026-11-21T05:00:00.000Z");
  assert.equal(zonedTimeToUtc("2026-07-01T12:00", "America/New_York")?.toISOString(), "2026-07-01T16:00:00.000Z"); // summer, UTC-4
  assert.equal(zonedTimeToUtc("2026-12-01T12:00", "America/New_York")?.toISOString(), "2026-12-01T17:00:00.000Z"); // winter, UTC-5
  assert.equal(zonedTimeToUtc("2026-11-21T00:00", "Asia/Dubai")?.toISOString(), "2026-11-20T20:00:00.000Z");
});

test("rejects impossible dates and unknown zones", () => {
  assert.equal(zonedTimeToUtc("2026-02-30T10:00", "Asia/Kolkata"), null);
  assert.equal(zonedTimeToUtc("2026-11-21T25:00", "Asia/Kolkata"), null);
  assert.equal(zonedTimeToUtc("21/11/2026 10:00", "Asia/Kolkata"), null);
  assert.equal(zonedTimeToUtc("2026-11-21T10:00", "Not/AZone"), null);
});

const base = {
  airline: "6E",
  flightNumber: "2345",
  flightDate: "2026-11-21",
  origin: "DEL",
  destination: "BLR",
  originTimeZone: "Asia/Kolkata",
  destinationTimeZone: "Asia/Kolkata",
  departureLocal: "2026-11-21T10:00",
  arrivalLocal: "2026-11-21T12:45",
};

test("builds a leg with boarding 40 minutes before departure", () => {
  const result = buildManualLeg(base);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.equal(result.leg.flightNumber, "6E2345");
  assert.equal(result.leg.departureTime, "2026-11-21T04:30:00.000Z");
  assert.equal(result.leg.boardingTime, "2026-11-21T03:50:00.000Z");
  assert.equal(result.leg.arrivalTime, "2026-11-21T07:15:00.000Z");
  assert.equal(result.leg.dataSource, "manual");
});

test("handles different time zones at each end", () => {
  // Dubai (UTC+4) 02:30 to Mumbai (UTC+5:30) 07:15 is a 3h15m flight.
  const result = buildManualLeg({
    ...base,
    origin: "DXB",
    destination: "BOM",
    originTimeZone: "Asia/Dubai",
    destinationTimeZone: "Asia/Kolkata",
    departureLocal: "2026-11-21T02:30",
    arrivalLocal: "2026-11-21T07:15",
  });
  assert.equal(result.ok, true);
  if (!result.ok) return;
  const hours = (Date.parse(result.leg.arrivalTime) - Date.parse(result.leg.departureTime)) / 3_600_000;
  assert.equal(hours, 3.25);
});

test("rejects times that cannot be a real flight", () => {
  assert.equal(buildManualLeg({ ...base, arrivalLocal: "2026-11-21T09:00" }).ok, false, "lands before departure");
  assert.equal(buildManualLeg({ ...base, arrivalLocal: "2026-11-23T12:45" }).ok, false, "longer than 22 hours");
  assert.equal(buildManualLeg({ ...base, destination: "DEL" }).ok, false, "same airport");
  assert.equal(buildManualLeg({ ...base, departureLocal: "nonsense" }).ok, false);
});
