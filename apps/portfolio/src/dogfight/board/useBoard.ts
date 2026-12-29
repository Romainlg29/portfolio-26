import { create } from "zustand";
import { goToStep } from "@/deck/useStep";
import type { ListedFlight } from "../flights/flight";
import type { Command } from "../input/bindings";
import type { DailyStanding } from "../net/dailyServer";
import type { Standing } from "../net/fetchLeaderboard";
import type { RoomTerms } from "../net/messages";
import type { Section } from "./commandRows";

/** The pages of the menu. Those of a fight that waits come last. */
export type BoardPage =
  | "fight"
  | "daily"
  | "join"
  | "rooms"
  | "openRoom"
  | "flights"
  | "pilots"
  | "keys"
  | "setup"
  | "credits"
  | "pause";

/** A command whose keys are changed. */
export type Rebinding = {
  command: Command;
  /** Which of its keys waits for another, or null while none does */
  place: number | null;
  /** Whether that is to be a long press */
  isLong?: boolean;
};

export type FlightList = {
  /** Null until those of this browser are read */
  flights: readonly ListedFlight[] | null;
  /** Whether the server did not say which it has */
  isPartial: boolean;
};

type BoardState = {
  page: BoardPage;
  /** Which part of a page that has too much for one screen */
  part: number;
  /** As much of an invitation's code as was typed */
  code: string;
  /** What the next room is opened with */
  terms: RoomTerms;
  /** Which kind of controls is shown */
  section: Section;
  rebinding: Rebinding | null;
  /** What the last change did */
  note: string;
  list: FlightList;
  /** Null until the server tells of them, or for good where it does not */
  standings: readonly Standing[] | null;
  /** The fastest at the challenge of today, in the same way */
  fastest: readonly DailyStanding[] | null;
  /** The recording of the fight against somebody that has just ended */
  flown: ListedFlight | null;
};

/** What the menu shows, beside what the fight itself knows. */
export const useBoard = create<BoardState>()(() => ({
  page: "fight",
  part: 0,
  code: "",
  terms: {
    isPublic: true,
    format: "freeForAll",
    battle: "dogfight",
    sky: "day",
    jets: 8,
    skill: "veteran",
  },
  section: "flying",
  rebinding: null,
  note: "",
  list: { flights: null, isPartial: false },
  standings: null,
  fastest: null,
  flown: null,
}));

export const openPage = (page: BoardPage): void => {
  useBoard.setState({
    page,
    part: 0,
    code: "",
    section: "flying",
    rebinding: null,
    note: "",
  });
  // Whoever goes elsewhere has left the questions, but for a friend's code
  goToStep(page === "join" || page === "rooms" ? "people" : "home");
};
