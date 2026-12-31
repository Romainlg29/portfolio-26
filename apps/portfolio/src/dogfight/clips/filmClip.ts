import type { Dogfight } from "../combat/Dogfight";
import type { ListedFlight } from "../flights/flight";
import { watchFlight } from "../replay/watchFlight";

/** Opens a flight only to make a clip of how it ended. */
export const editEnd = async (
  dogfight: Dogfight,
  flight: ListedFlight,
): Promise<void> => {
  await watchFlight(dogfight, flight);
  dogfight.clips.open(true);
};
