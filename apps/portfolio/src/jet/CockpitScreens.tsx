import { useAirframe } from "@aeronautic/controls/react";
import { type FC, useLayoutEffect, useMemo } from "react";
import type { Mesh } from "three";
import { type Paint, useConsole } from "@/consoles";
import { paintStandby } from "./paintAircraft";
import { paintMainScreen } from "./paintMainScreen";
import { useJetState } from "./settings";
import { useBlueprint } from "./useBlueprint";

/** One screen of the cockpit: a console, as the desk's monitors are. */
const CockpitScreen: FC<{
  mesh: Mesh;
  paint: Paint;
  widthPixels?: number;
}> = ({ mesh, paint, widthPixels }) => {
  const { screen } = useConsole(mesh, widthPixels);

  useLayoutEffect(() => screen.show(paint), [screen, paint]);

  return null;
};

/** The cockpit's two screens, on the meshes the model has for them. */
export const CockpitScreens: FC = () => {
  const root = useAirframe()?.root;
  const blueprint = useBlueprint();
  const state = useJetState();
  const paintMain = useMemo(
    () => paintMainScreen(blueprint, state),
    [blueprint, state],
  );
  const main = root?.getObjectByName("CKPT_Screen_Main_C");
  const standby = root?.getObjectByName("CKPT_Screen_Standby_C");

  if (!main || !standby) return null;

  return (
    <>
      <CockpitScreen mesh={main as Mesh} paint={paintMain} />
      <CockpitScreen
        mesh={standby as Mesh}
        paint={paintStandby}
        widthPixels={512}
      />
    </>
  );
};
