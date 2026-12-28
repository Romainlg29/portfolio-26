import type { BoardPilot } from "@/deck/board";
import { useDogfight } from "../../combat/useDogfight";
import { serverAddress } from "../../serverAddress";
import type { LivePage, ReadPage } from "../liveBoard";
import { useBoard } from "../useBoard";

const TITLE = "Best pilots";

/** The best of them, and the visitor after them who is not one. */
const readPilotsShown = (): readonly BoardPilot[] => {
  const { pilot } = useDogfight.getState();
  const best = (useBoard.getState().standings ?? []).map(
    ({ callsign, wins, losses, rating }, index): BoardPilot => ({
      place: index + 1,
      name: callsign,
      wins,
      losses,
      rating,
      isOwn: callsign === pilot?.callsign,
    }),
  );

  if (!pilot || best.some(({ isOwn }) => isOwn === true)) return best;

  const { callsign, wins, losses, rating } = pilot;

  return [
    ...best,
    { place: null, name: callsign, wins, losses, rating, isOwn: true },
  ];
};

const readNone = (): Pick<LivePage, "hero" | "lines"> => {
  if (serverAddress() === null) {
    return {
      hero: { picture: "ranked", text: "None here" },
      lines: ["There are no ranked fights here."],
    };
  }

  return useBoard.getState().standings
    ? {
        hero: { picture: "ranked", text: "Nobody yet" },
        lines: ["The first place is free."],
      }
    : { hero: { picture: "search", text: "One moment" } };
};

/** Who flies best, by ranked fights. */
export const readPilots: ReadPage = () => {
  const { standings } = useBoard.getState();

  return standings && standings.length > 0
    ? { title: TITLE, pilots: readPilotsShown(), groups: [] }
    : { title: TITLE, ...readNone(), groups: [] };
};
