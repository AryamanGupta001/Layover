import JourneyForm from "./JourneyForm";

export default function NewJourneyPage() {
  // With no flight API configured, the form asks for airports and times up front instead of after a failed lookup.
  const lookupEnabled = (process.env.FLIGHT_PROVIDER ?? "manual").toLowerCase() !== "manual";

  return (
    <main className="container">
      <h1>Add your journey</h1>
      <p className="lead">
        Your pool is formed at the airport where your whole trip ends, so add every flight if you are connecting.
      </p>
      <JourneyForm lookupEnabled={lookupEnabled} />
    </main>
  );
}
