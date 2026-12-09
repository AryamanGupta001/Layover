import { createAdminClient } from "@/lib/supabase/admin";
import { getProvider } from "./index";

// Server only. Keeps a traveler's own flight times current so delays show up in the pool page.
// Runs when they open the pool, at most once per leg every 15 minutes, and only for flights that
// are about to depart or are in the air. A failing provider never breaks the page.

const STALE_MS = 15 * 60_000;
const HOUR_MS = 3_600_000;

export async function refreshJourneyLegs(journeyId: string): Promise<void> {
  try {
    const provider = getProvider();
    if (!provider) return;

    const admin = createAdminClient();
    const { data: legs } = await admin
      .from("legs")
      .select("id, airline, flight_number, flight_date, origin_airport, departure_time, arrival_time, last_checked_at")
      .eq("journey_id", journeyId)
      .eq("data_source", "api");

    const now = Date.now();
    for (const leg of legs ?? []) {
      if (!leg.flight_date) continue;
      if (now - (leg.last_checked_at ? Date.parse(leg.last_checked_at) : 0) < STALE_MS) continue;
      if (now > Date.parse(leg.arrival_time) + 3 * HOUR_MS) continue; // landed, nothing left to learn
      if (Date.parse(leg.departure_time) - now > 24 * HOUR_MS) continue; // too early to be worth an API call

      const result = await provider.lookup({
        airline: leg.airline,
        flightNumber: String(leg.flight_number).slice(String(leg.airline).length),
        date: leg.flight_date,
        origin: leg.origin_airport,
      });

      // Always record the check, so a failing provider is not called on every page view.
      const checkedAt = new Date().toISOString();
      if (result.ok) {
        await admin
          .from("legs")
          .update({
            departure_time: result.leg.departureTime,
            boarding_time: result.leg.boardingTime,
            arrival_time: result.leg.arrivalTime,
            status: result.leg.status,
            last_checked_at: checkedAt,
          })
          .eq("id", leg.id);
      } else if (result.reason === "cancelled") {
        await admin.from("legs").update({ status: "Canceled", last_checked_at: checkedAt }).eq("id", leg.id);
      } else {
        await admin.from("legs").update({ last_checked_at: checkedAt }).eq("id", leg.id);
      }
    }
  } catch (error) {
    console.error("refresh: failed", error instanceof Error ? error.message : error);
  }
}
