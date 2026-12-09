import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { resolveLeg } from "@/lib/flights/resolve";
import type { Leg } from "@/lib/flights/types";
import { MAX_LEGS, validateChain, type LegRequest, type ManualFields, type Verification } from "@/lib/journey";
import { poolWindow } from "@/lib/pools";

const MAX_JOURNEYS_PER_DAY = 5;
const STILL_AT_AIRPORT_MS = 3 * 3_600_000; // allow joining until 3 hours after landing

const str = (value: unknown): string => (typeof value === "string" ? value : "");

// Never trust the shape of the request body. Keep only strings, and drop everything else.
function toLegRequest(value: unknown): LegRequest | null {
  if (typeof value !== "object" || value === null) return null;
  const v = value as Record<string, unknown>;

  let manual: ManualFields | undefined;
  if (typeof v.manual === "object" && v.manual !== null) {
    const m = v.manual as Record<string, unknown>;
    manual = {
      origin: str(m.origin).toUpperCase(),
      destination: str(m.destination).toUpperCase(),
      departureLocal: str(m.departureLocal),
      arrivalLocal: str(m.arrivalLocal),
    };
  }

  return {
    airline: str(v.airline).toUpperCase(),
    flightNumber: str(v.flightNumber),
    date: str(v.date),
    origin: str(v.origin).toUpperCase() || undefined,
    boardingPass: str(v.boardingPass) || undefined,
    manual,
  };
}

export async function POST(req: Request) {
  const supabase = createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Not signed in." }, { status: 401 });

  const { data: profile } = await supabase.from("profiles").select("id, full_name").eq("id", user.id).maybeSingle();
  if (!profile) return NextResponse.json({ error: "Complete your profile first." }, { status: 409 });

  const body = (await req.json().catch(() => null)) as { legs?: unknown } | null;
  const rawLegs = body?.legs;
  if (!Array.isArray(rawLegs) || rawLegs.length < 1 || rawLegs.length > MAX_LEGS) {
    return NextResponse.json({ error: `Send between 1 and ${MAX_LEGS} flights.` }, { status: 400 });
  }
  const requests = rawLegs.map(toLegRequest);
  if (requests.some((r) => r === null)) return NextResponse.json({ error: "Invalid flight details." }, { status: 400 });

  // Joining pools is cheap to abuse, so cap how many journeys one person can create a day.
  const admin = createAdminClient();
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await admin
    .from("journeys")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .gte("created_at", since);
  if ((count ?? 0) >= MAX_JOURNEYS_PER_DAY) {
    return NextResponse.json({ error: "You have added several journeys today. Try again tomorrow." }, { status: 429 });
  }

  // Resolve every flight. Stop at the first problem and say which flight it was.
  const legs: Leg[] = [];
  const verifications: Verification[] = [];
  for (let i = 0; i < requests.length; i++) {
    let resolved: Awaited<ReturnType<typeof resolveLeg>>;
    try {
      resolved = await resolveLeg(requests[i] as LegRequest, { index: i, profileName: profile.full_name as string });
    } catch (error) {
      console.error("journeys: resolve failed", error instanceof Error ? error.message : error);
      return NextResponse.json({ error: "Flight lookup is not set up correctly. Please try again later." }, { status: 500 });
    }
    if (!resolved.ok) {
      const { status, ...payload } = resolved;
      return NextResponse.json(payload, { status });
    }
    legs.push(resolved.leg);
    verifications.push(resolved.verification);
  }

  const chain = validateChain(legs);
  if (!chain.ok) return NextResponse.json({ error: chain.error }, { status: 422 });

  const first = legs[0];
  const last = legs[legs.length - 1];
  if (new Date(last.arrivalTime).getTime() < Date.now() - STILL_AT_AIRPORT_MS) {
    return NextResponse.json({ error: "That journey has already landed." }, { status: 422 });
  }

  const verification: Verification = verifications.every((v) => v === "boarding_pass") ? "boarding_pass" : "self_reported";
  const window = poolWindow(new Date(last.arrivalTime), last.destinationAirport);
  const checkedAt = new Date().toISOString();

  // Writes use the service role: users cannot create pools or journeys directly.
  const { data: pool, error: poolError } = await admin
    .from("pools")
    .upsert(
      {
        pool_key: window.key,
        airport: window.airport,
        window_start: window.start.toISOString(),
        window_end: window.end.toISOString(),
      },
      { onConflict: "pool_key" },
    )
    .select("id")
    .single();
  if (poolError || !pool) return NextResponse.json({ error: "Could not create the pool." }, { status: 500 });

  const { data: journey, error: journeyError } = await admin
    .from("journeys")
    .insert({
      user_id: user.id,
      origin_airport: first.originAirport,
      final_airport: last.destinationAirport,
      final_arrival: last.arrivalTime,
      pool_id: pool.id,
      verification,
    })
    .select("id")
    .single();
  if (journeyError || !journey) return NextResponse.json({ error: "Could not save the journey." }, { status: 500 });

  const { error: legsError } = await admin.from("legs").insert(
    legs.map((leg, index) => ({
      journey_id: journey.id,
      leg_index: index,
      airline: leg.airline,
      flight_number: leg.flightNumber,
      flight_date: leg.flightDate,
      origin_airport: leg.originAirport,
      destination_airport: leg.destinationAirport,
      departure_time: leg.departureTime,
      boarding_time: leg.boardingTime,
      arrival_time: leg.arrivalTime,
      status: leg.status,
      data_source: leg.dataSource,
      verification: verifications[index],
      last_checked_at: checkedAt,
    })),
  );
  if (legsError) {
    await admin.from("journeys").delete().eq("id", journey.id); // keep data consistent on partial failure
    return NextResponse.json({ error: "Could not save the flights." }, { status: 500 });
  }

  const { error: memberError } = await admin
    .from("pool_members")
    .upsert(
      { pool_id: pool.id, user_id: user.id, journey_id: journey.id, verification },
      { onConflict: "pool_id,user_id" },
    );
  if (memberError) {
    await admin.from("journeys").delete().eq("id", journey.id);
    return NextResponse.json({ error: "Could not join the pool." }, { status: 500 });
  }

  // Re-adding the same trip replaces the earlier entry. The membership now points at the new journey, so this is safe.
  await admin.from("journeys").delete().eq("user_id", user.id).eq("pool_id", pool.id).neq("id", journey.id);

  return NextResponse.json({ poolId: pool.id, journeyId: journey.id, verification });
}
