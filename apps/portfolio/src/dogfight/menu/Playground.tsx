import { type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import type { Drill } from "../net/messages";
import { DRILLS } from "./lobbyWords";

type PlaygroundProps = { dogfight: Dogfight };

const DrillKey: FC<PlaygroundProps & { drill: Drill; name: string }> = ({
  dogfight,
  drill,
  name,
}) => {
  const fly = useCallback(
    () => dogfight.ask({ type: "playground", drill }),
    [dogfight, drill],
  );

  return (
    <button type="button" className="key" onClick={fly}>
      {name}
    </button>
  );
};

/** Where one flies to get skill, with nobody who shoots back. */
export const Playground: FC<PlaygroundProps> = ({ dogfight }) => (
  <section>
    <h2>Playground</h2>
    <p>
      Get the feel of the jet first. Nobody shoots back, there is no clock, and
      missiles, rounds and flares come back.
    </p>
    <div className="keys">
      {DRILLS.map(({ drill, name }) => (
        <DrillKey key={drill} dogfight={dogfight} drill={drill} name={name} />
      ))}
    </div>
  </section>
);
