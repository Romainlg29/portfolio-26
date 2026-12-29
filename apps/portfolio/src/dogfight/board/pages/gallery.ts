import type { Dogfight } from "../../combat/Dogfight";
import type { ListedFlight } from "../../flights/flight";
import { describeLength, describeScore, isAlone } from "../../menu/flightWords";
import { useFlightReplay } from "../../replay/useFlightReplay";
import {
  type LiveKey,
  type LivePage,
  partOf,
  type ReadPage,
} from "../liveBoard";
import { openPage, useBoard } from "../useBoard";
import { CANNOT_SHOW, pictureOf, watchKey } from "./flights";

const galleryKey = (dogfight: Dogfight, flight: ListedFlight): LiveKey => {
  const { isLoading, press } = watchKey(dogfight, flight);
  const { opponent, pilot = "Somebody" } = flight;
  const length = describeLength(flight.seconds);
  // A flight alone is neither won nor lost
  const told = isAlone(opponent)
    ? `Free flight, ${length}`
    : `${describeScore(flight)} against ${opponent}, ${length}`;

  return {
    id: `shown-${flight.key}`,
    name: pilot,
    picture: pictureOf(flight),
    note: isLoading ? "Loading" : told,
    spoken: `Replay: ${pilot}, ${told}`,
    press,
  };
};

const readNone = (
  gallery: readonly ListedFlight[] | "failed" | null,
): Pick<LivePage, "hero" | "lines"> => {
  if (gallery === null) {
    return { hero: { picture: "search", text: "One moment" } };
  }
  if (gallery === "failed") {
    return { lines: ["The server did not send the gallery."] };
  }

  return gallery.length > 0
    ? {}
    : {
        hero: { picture: "playground", text: "Empty" },
        lines: ["Share one of your flights, and it is the first."],
      };
};

/** The flights that pilots show to everybody, the last that was shown first. */
export const readGallery: ReadPage = ({ dogfight, isCompact }) => {
  const { gallery } = useBoard.getState();
  const flights = gallery === "failed" ? [] : (gallery ?? []);
  const { shown, pager } = partOf(flights, isCompact ? 4 : 6);
  const { failed } = useFlightReplay.getState();

  return {
    title: "Gallery",
    back: { id: "back", name: "Back", press: () => openPage("flights") },
    ...readNone(gallery),
    alert: flights.some(({ key }) => key === failed) ? CANNOT_SHOW : null,
    tabs: pager,
    groups: [
      {
        columns: isCompact ? 2 : 3,
        keys: shown.map((flight) => galleryKey(dogfight, flight)),
      },
    ],
  };
};
