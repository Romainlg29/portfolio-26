import { create } from "zustand";
import { goToStep } from "@/deck/useStep";
import { shutWornKeys } from "@/deck/wornKeys";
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
  | "gallery"
  | "pilots"
  | "keys"
  | "setup"
  | "account"
  | "credits"
  | "pause";

/** What the set-up is parted into. That of the view is the seat in a headset. */
export type SetupPart = "general" | "sound" | "view" | "helmet";

/** What is typed on the page of the account. */
export type AccountField = "create" | "rename" | "recover" | "letIn";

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
  /** As much of an invitation's code, or of what the account asks for, as was typed */
  code: string;
  field: AccountField | null;
  /** Whether the owner is asked how to sign in a headset */
  isPairing: boolean;
  /** What the next room is opened with */
  terms: RoomTerms;
  /** Which kind of controls is shown */
  section: Section;
  /** And which part of the set-up */
  setup: SetupPart;
  rebinding: Rebinding | null;
  /** What the last change did */
  note: string;
  list: FlightList;
  /** Whether a press on one of them shares it, and does not show it */
  isSharing: boolean;
  /** What others show. Null until the server tells of it */
  gallery: readonly ListedFlight[] | "failed" | null;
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
  field: null,
  isPairing: false,
  terms: {
    isPublic: true,
    format: "freeForAll",
    battle: "dogfight",
    sky: "day",
    jets: 8,
    skill: "veteran",
  },
  section: "flying",
  setup: "general",
  rebinding: null,
  note: "",
  list: { flights: null, isPartial: false },
  isSharing: false,
  gallery: null,
  standings: null,
  fastest: null,
  flown: null,
}));

export const openPage = (page: BoardPage): void => {
  shutWornKeys();
  useBoard.setState({
    page,
    part: 0,
    code: "",
    field: null,
    isPairing: false,
    section: "flying",
    setup: "general",
    rebinding: null,
    note: "",
    isSharing: false,
  });
  // Whoever goes elsewhere has left the questions, but for a friend's code
  goToStep(page === "join" || page === "rooms" ? "people" : "home");
};
