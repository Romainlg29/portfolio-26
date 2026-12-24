import { type FC, type ReactNode, use } from "react";
import { bakedModel, showReflected } from "@/hangar";
import { once } from "@/scene/once";
import { DeskContext } from "./deskContext";
import { type DeskParts, readDesk } from "./deskParts";
import { JetButton } from "./JetButton";
import { Keyboard } from "./Keyboard";
import { Mouse } from "./Mouse";

const loadDesk = once(async (): Promise<DeskParts> => {
  const parts = readDesk(await bakedModel("/models/desk.glb"));

  showReflected(parts.body);

  return parts;
});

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
