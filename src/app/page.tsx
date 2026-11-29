import { StreamGate } from "@/components/venue/StreamGate";
import { VenueApp } from "@/components/venue/VenueApp";

export default function Home() {
  return (
    <StreamGate>
      <VenueApp />
    </StreamGate>
  );
}
