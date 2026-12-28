import { type FC, useCallback } from "react";
import { FullscreenKey } from "@/shell/FullscreenKey";
import type { Dogfight } from "../combat/Dogfight";
import { isPlayground, useDogfight } from "../combat/useDogfight";
import { ControlsMenu } from "./controls/ControlsMenu";
import { SoundKey } from "./SoundKey";
import { VrKey } from "./VrKey";

/** The menu over a fight. Only training waits behind it. */
export const PauseMenu: FC<{ dogfight: Dogfight }> = ({ dogfight }) => {
  const isTraining = useDogfight((state) => state.mode === "training");
  const isAlone = useDogfight(isPlayground);
  const goOn = useCallback(() => dogfight.goOn(), [dogfight]);
  const leave = useCallback(() => dogfight.leaveFight(), [dogfight]);

  return (
    <main className="panel">
      <FullscreenKey className="key fullscreen" />
      <h1>{isTraining ? "Paused" : "The fight goes on"}</h1>
      <div className="keys">
        <button type="button" className="key main" onClick={goOn}>
          Go on
        </button>
        <button type="button" className="key" onClick={leave}>
          {isAlone ? "Stop flying" : "Give up"}
        </button>
      </div>
      <VrKey />
      <ControlsMenu />
      <SoundKey />
    </main>
  );
};
