import { useDogfight } from "../../combat/useDogfight";
import { serverAddress } from "../../serverAddress";
import type { ReadPage } from "../liveBoard";
import { useBoard } from "../useBoard";

const readLines = (): readonly string[] => {
  const { standings } = useBoard.getState();

  if (serverAddress() === null) return ["There are no ranked fights here."];
  if (!standings) return ["Asking the server for the best pilots."];
  if (standings.length === 0) {
    return ["Nobody has flown a ranked fight yet. The first place is free."];
  }

  return ["The best pilots: won, lost, and rating."];
};

/** Who flies best, by ranked fights. */
export const readPilots: ReadPage = () => {
  const { pilot } = useDogfight.getState();
  const { standings } = useBoard.getState();

  return {
    title: "Best pilots",
    lines: readLines(),
    entries: (standings ?? []).map(
      ({ callsign, wins, losses, rating }, index) => ({
        name: `${index + 1}. ${callsign}`,
        value: `${wins}  ${losses}  ${Math.round(rating)}`,
        isOwn: callsign === pilot?.callsign,
      }),
    ),
    groups: [],
  };
};
