import { createContext, useContext } from "react";
import type { DeskParts } from "./deskParts";

export const DeskContext = createContext<DeskParts | null>(null);

/** The parts of the desk this is on. */
export const useDesk = (): DeskParts => {
  const desk = useContext(DeskContext);

  if (desk === null) {
    throw new Error("<Monitor>, <Keyboard> and <Mouse> must sit inside <Desk>");
  }

  return desk;
};
