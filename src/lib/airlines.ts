// IATA airline codes shown in the picker. Boarding passes carry the same 2-character codes.
// To support another airline, add a line here.
export const AIRLINES = [
  { code: "6E", name: "IndiGo" },
  { code: "AI", name: "Air India" },
  { code: "IX", name: "Air India Express" },
  { code: "SG", name: "SpiceJet" },
  { code: "QP", name: "Akasa Air" },
  { code: "EK", name: "Emirates" },
  { code: "QR", name: "Qatar Airways" },
  { code: "EY", name: "Etihad Airways" },
  { code: "GF", name: "Gulf Air" },
  { code: "WY", name: "Oman Air" },
  { code: "SV", name: "Saudia" },
  { code: "TK", name: "Turkish Airlines" },
  { code: "SQ", name: "Singapore Airlines" },
  { code: "TG", name: "Thai Airways" },
  { code: "MH", name: "Malaysia Airlines" },
  { code: "CX", name: "Cathay Pacific" },
  { code: "UL", name: "SriLankan Airlines" },
  { code: "BA", name: "British Airways" },
  { code: "LH", name: "Lufthansa" },
  { code: "AF", name: "Air France" },
  { code: "KL", name: "KLM" },
  { code: "QF", name: "Qantas" },
  { code: "UA", name: "United Airlines" },
  { code: "AA", name: "American Airlines" },
  { code: "DL", name: "Delta Air Lines" },
] as const;

export function isKnownAirline(code: string): boolean {
  return AIRLINES.some((airline) => airline.code === code);
}
