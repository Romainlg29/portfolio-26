import type { PilotMessage, ServerMessage } from "./messages";

/** How a page speaks with whatever runs its fight. */
export type Line = {
  send: (message: PilotMessage) => void;
  close: () => void;
};

/** Who listens on a line. */
export type LineListener = {
  onMessage: (message: ServerMessage) => void;
  /** It was cut, or is there: again, or at last */
  onOpen?: (isOpen: boolean) => void;
};
