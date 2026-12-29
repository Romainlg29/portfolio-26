import type { PictureName } from "@/deck/board";
import type { Dogfight } from "../../combat/Dogfight";
import type { ListedFlight } from "../../flights/flight";
import {
  describeMoment,
  describeOpponent,
  describeScore,
  isAlone,
} from "../../menu/flightWords";
import { isShown, toggleShown, useSharing } from "../../gallery/useSharing";
import { serverAddress } from "../../serverAddress";
import { useFlightReplay } from "../../replay/useFlightReplay";
import { watchFlight } from "../../replay/watchFlight";
import {
  type LiveKey,
  type LivePage,
  partOf,
  type ReadPage,
} from "../liveBoard";
import { type FlightList, openPage, useBoard } from "../useBoard";

export const CANNOT_SHOW = "This flight cannot be shown.";

/** Shows a whole flight again. */
export const watchKey = (
  dogfight: Dogfight,
  flight: ListedFlight,
): Pick<LiveKey, "press"> & { isLoading: boolean } => ({
  isLoading: useFlightReplay.getState().loading === flight.key,
  press: () => void watchFlight(dogfight, flight),
});

/** How it went, and nothing of that for a flight that was only left. */
export const pictureOf = ({
  opponent,
  score,
  ending,
}: ListedFlight): PictureName => {
  if (isAlone(opponent)) return "playground";

  return ending === null || score === null ? "leave" : score;
};

const flightKey = (dogfight: Dogfight, flight: ListedFlight): LiveKey => {
  const { isLoading, press } = watchKey(dogfight, flight);
  const opponent = describeOpponent(flight.opponent);
  const moment = describeMoment(flight.endedAt);
  const score = describeScore(flight);
  // A flight alone is neither won nor lost
  const told = isAlone(flight.opponent) ? moment : `${score}, ${moment}`;

  return {
    id: `flight-${flight.key}`,
    name: isAlone(flight.opponent) ? opponent : flight.opponent,
    picture: pictureOf(flight),
    note: isLoading ? "Loading" : told,
    spoken: `Replay: ${opponent}, ${told}`,
    press,
  };
};

/** The same one, to be shared or to be had back. */
const shareCard = (flight: ListedFlight): LiveKey => {
  const isOn = isShown(flight);
  const isBusy = useSharing.getState().busy === flight.serverId;
  const opponent = describeOpponent(flight.opponent);
  const moment = describeMoment(flight.endedAt);
  const stands = isOn ? "Everybody sees it" : "Only for who flew it";

  return {
    id: `share-${flight.key}`,
    name: isAlone(flight.opponent) ? opponent : flight.opponent,
    picture: pictureOf(flight),
    note: isBusy ? "One moment" : `${isOn ? "Shared" : "Private"}, ${moment}`,
    spoken: `${isOn ? "Take out of" : "Share in"} the gallery: ${opponent}, ${moment}. ${stands}`,
    isOn,
    press: () => void toggleShown(flight),
  };
};

/** Without a server there is nobody to share them with. */
const galleryKeys = (
  isSharing: boolean,
  hasAny: boolean,
): readonly LiveKey[] => {
  if (serverAddress() === null) return [];

  const shareKey: LiveKey = {
    id: "share-flights",
    name: isSharing ? "Done" : "Share flights",
    press: () => useBoard.setState({ isSharing: !isSharing, part: 0 }),
  };

  return [
    { id: "gallery", name: "Gallery", press: () => openPage("gallery") },
    ...(hasAny ? [shareKey] : []),
  ];
};

const readNone = ({ flights }: FlightList): LivePage["hero"] => {
  if (flights === null) return { picture: "search", text: "One moment" };

  return flights.length === 0
    ? { picture: "playground", text: "None yet" }
    : null;
};

const readLines = (
  { isPartial }: FlightList,
  isSharing: boolean,
): readonly string[] => {
  if (isPartial) return ["The server did not send its flights."];

  return isSharing
    ? ["Press one to show it to everybody in the gallery, or to hide it again."]
    : [];
};

/** What was flown before, to be seen again from its start to its end. */
export const readFlights: ReadPage = ({ dogfight, isCompact }) => {
  const { list, isSharing } = useBoard.getState();
  const all = list.flights ?? [];
  // One that the server does not have, it cannot show
  const sharable = all.filter(({ serverId }) => serverId !== null);
  const flights = isSharing ? sharable : all;
  const { shown, pager } = partOf(flights, isCompact ? 4 : 6);
  const { failed } = useFlightReplay.getState();
  const refused = isSharing ? useSharing.getState().refused : null;
  const cannotShow = flights.some(({ key }) => key === failed);

  return {
    title: isSharing ? "Share your flights" : "Your flights",
    hero: readNone(list),
    lines: readLines(list, isSharing),
    alert: refused?.words ?? (cannotShow ? CANNOT_SHOW : null),
    tabs: [...galleryKeys(isSharing, sharable.length > 0), ...pager],
    groups: [
      {
        columns: isCompact ? 2 : 3,
        keys: shown.map((flight) =>
          isSharing ? shareCard(flight) : flightKey(dogfight, flight),
        ),
      },
    ],
  };
};
