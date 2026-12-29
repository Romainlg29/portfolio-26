import type { Heard } from "@/deck/board";
import type { Dogfight } from "../combat/Dogfight";
import { boardContext } from "./boardContext";
import { hearAccount } from "./pages/accountFields";
import { hearCode } from "./pages/join";
import { hearKey } from "./pages/keys";
import { readBoard } from "./readBoard";
import { useBoard } from "./useBoard";

/** Takes in what was typed, as far as the menu still listens. */
export const hearOnBoard = (dogfight: Dogfight, heard: Heard): void => {
  const context = boardContext(dogfight);
  const { listens } = readBoard(context);

  if (listens === "letters") {
    if (useBoard.getState().page === "account") hearAccount(heard);
    else hearCode(dogfight, heard);
  }
  if (listens === "anything") hearKey(heard, context.layout);
};
