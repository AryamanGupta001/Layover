"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import BoardingPassScanner from "@/components/BoardingPassScanner";
import { AIRLINES, isKnownAirline } from "@/lib/airlines";
import { AIRPORTS, airportLabel } from "@/lib/airports";
import { parseBcbp, resolveFlightDate } from "@/lib/bcbp";
import type { Candidate } from "@/lib/flights/types";
import { MAX_LEGS } from "@/lib/journey";

type ManualState = { origin: string; destination: string; departureTime: string; arrival: string };

type LegState = {
  airline: string;
  flightNumber: string;
  date: string;
  origin?: string; // chosen segment of a multi-stop flight
  boardingPass?: string; // raw barcode text, kept in memory only and sent once on submit
  passSummary?: string;
  showManual: boolean;
  manual: ManualState;
  candidates?: Candidate[];
  message?: string;
};

type ServerError = {
  error?: string;
  legIndex?: number;
  needsManual?: boolean;
  candidates?: Candidate[];
};

const emptyLeg = (showManual: boolean): LegState => ({
  airline: AIRLINES[0].code,
  flightNumber: "",
  date: "",
  showManual,
  manual: { origin: "", destination: "", departureTime: "", arrival: "" },
});

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

export default function JourneyForm({ lookupEnabled }: { lookupEnabled: boolean }) {
  const router = useRouter();
  const [hasConnections, setHasConnections] = useState(false);
  const [connections, setConnections] = useState(1);
  const [legs, setLegs] = useState<LegState[]>(() => Array.from({ length: MAX_LEGS }, () => emptyLeg(!lookupEnabled)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const total = hasConnections ? connections + 1 : 1;

  function patch(index: number, change: Partial<LegState>) {
    setLegs((prev) => prev.map((leg, i) => (i === index ? { ...leg, ...change } : leg)));
  }

  function patchManual(index: number, change: Partial<ManualState>) {
    setLegs((prev) => prev.map((leg, i) => (i === index ? { ...leg, manual: { ...leg.manual, ...change } } : leg)));
  }

  function handleScan(index: number, raw: string) {
    const parsed = parseBcbp(raw);
    if (!parsed.ok) return patch(index, { message: parsed.error });

    const first = parsed.pass.legs[0];
    const date = resolveFlightDate(first.dayOfYear);
    if (!isKnownAirline(first.carrier)) {
      return patch(index, { message: `We do not support airline ${first.carrier} yet. Enter your flight by hand.` });
    }
    if (!date) return patch(index, { message: "Could not work out the flight date from that barcode." });

    setLegs((prev) =>
      prev.map((leg, i) =>
        i === index
          ? {
              ...leg,
              airline: first.carrier,
              flightNumber: first.flightNumber,
              date,
              origin: first.origin,
              boardingPass: raw,
              passSummary: `${airportLabel(first.origin)} to ${airportLabel(first.destination)} · ${parsed.pass.firstName} ${parsed.pass.surname}`.trim(),
              manual: { ...leg.manual, origin: first.origin, destination: first.destination },
              candidates: undefined,
              message: undefined,
            }
          : leg,
      ),
    );
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setLegs((prev) => prev.map((leg) => ({ ...leg, message: undefined })));

    const payload = legs.slice(0, total).map((leg) => ({
      airline: leg.airline,
      flightNumber: leg.flightNumber,
      date: leg.date,
      origin: leg.origin,
      boardingPass: leg.boardingPass,
      manual: leg.showManual
        ? {
            origin: leg.manual.origin.trim().toUpperCase(),
            destination: leg.manual.destination.trim().toUpperCase(),
            departureLocal: leg.date && leg.manual.departureTime ? `${leg.date}T${leg.manual.departureTime}` : "",
            arrivalLocal: leg.manual.arrival,
          }
        : undefined,
    }));

    const res = await fetch("/api/journeys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ legs: payload }),
    }).catch(() => null);
    setBusy(false);

    if (!res) return setError("Could not reach the server. Check your connection and try again.");
    const data = (await res.json().catch(() => ({}))) as ServerError & { poolId?: string };

    if (res.status === 401) return router.push("/login");
    if (res.status === 409 && !data.candidates) return router.push("/profile");
    if (res.ok && data.poolId) return router.push(`/pool/${data.poolId}`);

    const message = data.error ?? "Something went wrong. Please try again.";
    if (typeof data.legIndex === "number") {
      patch(data.legIndex, {
        message,
        candidates: data.candidates,
        showManual: data.needsManual ? true : legs[data.legIndex].showManual,
      });
    } else {
      setError(message);
    }
  }

  return (
    <form onSubmit={submit}>
      <datalist id="airports">
        {AIRPORTS.map((airport) => (
          <option key={airport.iata} value={airport.iata}>
            {airport.city}
          </option>
        ))}
      </datalist>

      <div className="card">
        <h2>Connecting flights</h2>
        <label htmlFor="hasConnections">Do you have a connecting flight?</label>
        <select
          id="hasConnections"
          value={hasConnections ? "yes" : "no"}
          onChange={(e) => setHasConnections(e.target.value === "yes")}
        >
          <option value="no">No, a single flight</option>
          <option value="yes">Yes</option>
        </select>

        {hasConnections && (
          <>
            <label htmlFor="connections">How many connecting flights?</label>
            <select id="connections" value={connections} onChange={(e) => setConnections(Number(e.target.value))}>
              {Array.from({ length: MAX_LEGS - 1 }, (_, i) => i + 1).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </>
        )}
      </div>

      {legs.slice(0, total).map((leg, i) => (
        <div className="card" key={i}>
          <h2>{i === 0 ? "Your first flight" : `Connecting flight ${i}`}</h2>

          <div className="row">
            <div>
              <label htmlFor={`airline-${i}`}>Airline</label>
              <select id={`airline-${i}`} value={leg.airline} onChange={(e) => patch(i, { airline: e.target.value, origin: undefined, boardingPass: undefined, passSummary: undefined })}>
                {AIRLINES.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.name} ({a.code})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor={`fn-${i}`}>Flight number</label>
              <input
                id={`fn-${i}`}
                required
                inputMode="numeric"
                maxLength={6}
                value={leg.flightNumber}
                onChange={(e) => patch(i, { flightNumber: e.target.value, origin: undefined, boardingPass: undefined, passSummary: undefined })}
                placeholder="2345"
              />
            </div>
          </div>

          <label htmlFor={`date-${i}`}>Departure date</label>
          <input
            id={`date-${i}`}
            type="date"
            required
            value={leg.date}
            onChange={(e) => patch(i, { date: e.target.value, boardingPass: undefined, passSummary: undefined })}
          />

          {leg.passSummary ? (
            <p className="pass-chip">
              Boarding pass attached: {leg.passSummary}{" "}
              <button type="button" className="link-button" onClick={() => patch(i, { boardingPass: undefined, passSummary: undefined })}>
                Remove
              </button>
            </p>
          ) : (
            <>
              <label>Boarding pass (optional)</label>
              <p className="muted" style={{ margin: "0 0 8px" }}>
                Scanning your boarding pass fills in this flight and earns a &ldquo;boarding pass checked&rdquo; badge. The barcode is
                checked on our server and never saved.
              </p>
              <BoardingPassScanner onScan={(raw) => handleScan(i, raw)} />
            </>
          )}

          {leg.candidates && leg.candidates.length > 0 && (
            <fieldset className="segments">
              <legend>Which segment are you on?</legend>
              {leg.candidates.map((c) => (
                <label key={`${c.origin}-${c.destination}-${c.departureTime}`} className="segment">
                  <input
                    type="radio"
                    name={`segment-${i}`}
                    onChange={() => patch(i, { origin: c.origin, candidates: undefined, message: `Selected ${c.origin} to ${c.destination}. Press the button below again.` })}
                  />{" "}
                  {airportLabel(c.origin)} to {airportLabel(c.destination)}, departs {formatTime(c.departureTime)} your time
                </label>
              ))}
            </fieldset>
          )}

          {leg.showManual ? (
            <div className="manual">
              <h3>Your flight times</h3>
              <p className="muted" style={{ margin: "0 0 4px" }}>
                Use each airport&rsquo;s local time, as printed on your ticket.
              </p>
              <div className="row">
                <div>
                  <label htmlFor={`from-${i}`}>Departing from</label>
                  <input id={`from-${i}`} list="airports" required maxLength={3} value={leg.manual.origin} onChange={(e) => patchManual(i, { origin: e.target.value.toUpperCase() })} placeholder="DEL" />
                </div>
                <div>
                  <label htmlFor={`to-${i}`}>Landing at</label>
                  <input id={`to-${i}`} list="airports" required maxLength={3} value={leg.manual.destination} onChange={(e) => patchManual(i, { destination: e.target.value.toUpperCase() })} placeholder="BLR" />
                </div>
              </div>
              <div className="row">
                <div>
                  <label htmlFor={`dep-${i}`}>Departure time</label>
                  <input id={`dep-${i}`} type="time" required value={leg.manual.departureTime} onChange={(e) => patchManual(i, { departureTime: e.target.value })} />
                </div>
                <div>
                  <label htmlFor={`arr-${i}`}>Landing date and time</label>
                  <input id={`arr-${i}`} type="datetime-local" required value={leg.manual.arrival} onChange={(e) => patchManual(i, { arrival: e.target.value })} />
                </div>
              </div>
            </div>
          ) : (
            <button type="button" className="link-button" style={{ marginTop: 12 }} onClick={() => patch(i, { showManual: true })}>
              Enter my times manually instead
            </button>
          )}

          {leg.message && <p className="error">{leg.message}</p>}
        </div>
      ))}

      <button className="btn" type="submit" disabled={busy}>
        {busy ? "Finding your pool..." : "Find my pool"}
      </button>
      {error && <p className="error">{error}</p>}
    </form>
  );
}
