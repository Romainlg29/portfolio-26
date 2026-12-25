import { type FC, type ReactNode, use } from "react";
import { DeskContext } from "./deskContext";
import { JetButton } from "./JetButton";
import { Keyboard } from "./Keyboard";
import { loadDesk } from "./loadDesk";
import { Mouse } from "./Mouse";

/**
 * The operator's desk, with its keyboard, its mouse and the button for the
 * jet. What it holds, such as `<Monitor>`s, finds its place on it.
 */
export const Desk: FC<{ children?: ReactNode }> = ({ children }) => {
  const parts = use(loadDesk());

  return (
    <DeskContext value={parts}>
      <primitive object={parts.body} />
      <Keyboard />
      <Mouse />
      <JetButton />
      {children}
    </DeskContext>
  );
};
