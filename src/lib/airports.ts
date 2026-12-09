// Airports used for manual entry and for friendly names. The time zone makes manual landing
// times exact. To support another airport, add a line here (IATA code, city, IANA time zone).
// Airports missing from this list still work through the flight-lookup API, shown by code only.

export type Airport = { iata: string; city: string; timeZone: string };

const IN = "Asia/Kolkata";

export const AIRPORTS: Airport[] = [
  // India
  { iata: "DEL", city: "Delhi", timeZone: IN },
  { iata: "BOM", city: "Mumbai", timeZone: IN },
  { iata: "BLR", city: "Bengaluru", timeZone: IN },
  { iata: "HYD", city: "Hyderabad", timeZone: IN },
  { iata: "MAA", city: "Chennai", timeZone: IN },
  { iata: "CCU", city: "Kolkata", timeZone: IN },
  { iata: "AMD", city: "Ahmedabad", timeZone: IN },
  { iata: "PNQ", city: "Pune", timeZone: IN },
  { iata: "GOI", city: "Goa (Dabolim)", timeZone: IN },
  { iata: "GOX", city: "Goa (Mopa)", timeZone: IN },
  { iata: "COK", city: "Kochi", timeZone: IN },
  { iata: "TRV", city: "Thiruvananthapuram", timeZone: IN },
  { iata: "CCJ", city: "Kozhikode", timeZone: IN },
  { iata: "CJB", city: "Coimbatore", timeZone: IN },
  { iata: "IXE", city: "Mangaluru", timeZone: IN },
  { iata: "IXM", city: "Madurai", timeZone: IN },
  { iata: "TRZ", city: "Tiruchirappalli", timeZone: IN },
  { iata: "VTZ", city: "Visakhapatnam", timeZone: IN },
  { iata: "JAI", city: "Jaipur", timeZone: IN },
  { iata: "UDR", city: "Udaipur", timeZone: IN },
  { iata: "JDH", city: "Jodhpur", timeZone: IN },
  { iata: "LKO", city: "Lucknow", timeZone: IN },
  { iata: "VNS", city: "Varanasi", timeZone: IN },
  { iata: "PAT", city: "Patna", timeZone: IN },
  { iata: "IXR", city: "Ranchi", timeZone: IN },
  { iata: "BBI", city: "Bhubaneswar", timeZone: IN },
  { iata: "GAU", city: "Guwahati", timeZone: IN },
  { iata: "IXB", city: "Bagdogra", timeZone: IN },
  { iata: "NAG", city: "Nagpur", timeZone: IN },
  { iata: "IDR", city: "Indore", timeZone: IN },
  { iata: "BHO", city: "Bhopal", timeZone: IN },
  { iata: "RPR", city: "Raipur", timeZone: IN },
  { iata: "IXC", city: "Chandigarh", timeZone: IN },
  { iata: "ATQ", city: "Amritsar", timeZone: IN },
  { iata: "DED", city: "Dehradun", timeZone: IN },
  { iata: "SXR", city: "Srinagar", timeZone: IN },
  { iata: "IXJ", city: "Jammu", timeZone: IN },
  // Middle East
  { iata: "DXB", city: "Dubai", timeZone: "Asia/Dubai" },
  { iata: "AUH", city: "Abu Dhabi", timeZone: "Asia/Dubai" },
  { iata: "SHJ", city: "Sharjah", timeZone: "Asia/Dubai" },
  { iata: "DOH", city: "Doha", timeZone: "Asia/Qatar" },
  { iata: "BAH", city: "Bahrain", timeZone: "Asia/Bahrain" },
  { iata: "KWI", city: "Kuwait City", timeZone: "Asia/Kuwait" },
  { iata: "MCT", city: "Muscat", timeZone: "Asia/Muscat" },
  { iata: "RUH", city: "Riyadh", timeZone: "Asia/Riyadh" },
  { iata: "JED", city: "Jeddah", timeZone: "Asia/Riyadh" },
  { iata: "IST", city: "Istanbul", timeZone: "Europe/Istanbul" },
  // South and Southeast Asia
  { iata: "CMB", city: "Colombo", timeZone: "Asia/Colombo" },
  { iata: "KTM", city: "Kathmandu", timeZone: "Asia/Kathmandu" },
  { iata: "DAC", city: "Dhaka", timeZone: "Asia/Dhaka" },
  { iata: "MLE", city: "Malé", timeZone: "Indian/Maldives" },
  { iata: "SIN", city: "Singapore", timeZone: "Asia/Singapore" },
  { iata: "KUL", city: "Kuala Lumpur", timeZone: "Asia/Kuala_Lumpur" },
  { iata: "BKK", city: "Bangkok", timeZone: "Asia/Bangkok" },
  // East Asia and Oceania
  { iata: "HKG", city: "Hong Kong", timeZone: "Asia/Hong_Kong" },
  { iata: "PVG", city: "Shanghai", timeZone: "Asia/Shanghai" },
  { iata: "PEK", city: "Beijing", timeZone: "Asia/Shanghai" },
  { iata: "NRT", city: "Tokyo (Narita)", timeZone: "Asia/Tokyo" },
  { iata: "HND", city: "Tokyo (Haneda)", timeZone: "Asia/Tokyo" },
  { iata: "ICN", city: "Seoul", timeZone: "Asia/Seoul" },
  { iata: "SYD", city: "Sydney", timeZone: "Australia/Sydney" },
  { iata: "MEL", city: "Melbourne", timeZone: "Australia/Melbourne" },
  // Europe
  { iata: "LHR", city: "London (Heathrow)", timeZone: "Europe/London" },
  { iata: "LGW", city: "London (Gatwick)", timeZone: "Europe/London" },
  { iata: "CDG", city: "Paris", timeZone: "Europe/Paris" },
  { iata: "AMS", city: "Amsterdam", timeZone: "Europe/Amsterdam" },
  { iata: "FRA", city: "Frankfurt", timeZone: "Europe/Berlin" },
  { iata: "MUC", city: "Munich", timeZone: "Europe/Berlin" },
  { iata: "ZRH", city: "Zurich", timeZone: "Europe/Zurich" },
  { iata: "FCO", city: "Rome", timeZone: "Europe/Rome" },
  { iata: "MAD", city: "Madrid", timeZone: "Europe/Madrid" },
  // Americas
  { iata: "JFK", city: "New York (JFK)", timeZone: "America/New_York" },
  { iata: "EWR", city: "Newark", timeZone: "America/New_York" },
  { iata: "IAD", city: "Washington (Dulles)", timeZone: "America/New_York" },
  { iata: "BOS", city: "Boston", timeZone: "America/New_York" },
  { iata: "ORD", city: "Chicago", timeZone: "America/Chicago" },
  { iata: "SFO", city: "San Francisco", timeZone: "America/Los_Angeles" },
  { iata: "LAX", city: "Los Angeles", timeZone: "America/Los_Angeles" },
  { iata: "YYZ", city: "Toronto", timeZone: "America/Toronto" },
  { iata: "YVR", city: "Vancouver", timeZone: "America/Vancouver" },
  // Africa
  { iata: "JNB", city: "Johannesburg", timeZone: "Africa/Johannesburg" },
  { iata: "NBO", city: "Nairobi", timeZone: "Africa/Nairobi" },
  { iata: "CAI", city: "Cairo", timeZone: "Africa/Cairo" },
];

const BY_CODE = new Map(AIRPORTS.map((airport) => [airport.iata, airport]));

export function getAirport(iata: string): Airport | undefined {
  return BY_CODE.get(iata.trim().toUpperCase());
}

/** "Bengaluru (BLR)" when known, otherwise just the code. */
export function airportLabel(iata: string): string {
  const airport = getAirport(iata);
  return airport ? `${airport.city} (${airport.iata})` : iata;
}
