import { isCalm } from "@/scene/isCalm";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import type { ListedFlight } from "../flights/flight";
import { useFlightReplay } from "./useFlightReplay";

/** Fetches a flight, wherever it is kept, and shows it from its start. */
export const watchFlight = async (
  { flights, film }: Pick<Dogfight, "flights" | "film">,
  flight: ListedFlight,
): Promise<void> => {
  const { key } = flight;
  /** Another one can have been chosen meanwhile, or a fight have begun */
  const isWanted = () =>
    useFlightReplay.getState().loading === key &&
    useDogfight.getState().stage !== "fight";

  useFlightReplay.setState({ loading: key, failed: null });
  try {
    const file = await flights.read(flight);

    if (!isWanted()) return;
    if (film.open(file, flight)) {
      // One that goes from place to place is no rest for the eyes
      film.film(isCalm() ? "chase" : "auto");
      useFlightReplay.setState({ watched: key });

      return;
    }
  } catch {
    if (!isWanted()) return;
  }
  useFlightReplay.setState({ loading: null, failed: key });
};
