import { readQuality } from "@/quality";
import type { Dogfight } from "../combat/Dogfight";
import type { ListedFlight } from "../flights/flight";
import { watchFlight } from "../replay/watchFlight";
import { clipSizeFor, shapeFor, windowSize } from "./clipPicture";
import type { ClipStudio } from "./ClipStudio";
import { useClipStyle } from "./useClipStyle";

/** Films the clip as it was edited. */
export const filmClip = (clips: ClipStudio): Promise<void> => {
  const shape = useClipStyle.getState().shape ?? shapeFor(windowSize());

  return clips.film(clipSizeFor(shape, readQuality().tier === "high"));
};

/** Opens a flight only to make a clip of how it ended. */
export const editEnd = async (
  dogfight: Dogfight,
  flight: ListedFlight,
): Promise<void> => {
  await watchFlight(dogfight, flight);
  dogfight.clips.open(true);
};
