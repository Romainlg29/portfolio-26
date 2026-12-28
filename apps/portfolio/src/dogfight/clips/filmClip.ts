import { readQuality } from "@/quality";
import type { Dogfight } from "../combat/Dogfight";
import type { ListedFlight } from "../flights/flight";
import { watchFlight } from "../replay/watchFlight";
import { clipSizeFor } from "./clipPicture";
import type { ClipStudio } from "./ClipStudio";

/** Films the replay that is shown, in the shape of the window. */
export const filmClip = (
  clips: ClipStudio,
  closesAfter = false,
): Promise<void> =>
  clips.begin(
    clipSizeFor(
      { width: innerWidth, height: innerHeight },
      readQuality().tier === "high",
    ),
    closesAfter,
  );

/** Opens a flight only to film how it ended. */
export const filmEnd = async (
  dogfight: Dogfight,
  flight: ListedFlight,
): Promise<void> => {
  await watchFlight(dogfight, flight);
  await filmClip(dogfight.clips, true);
};
