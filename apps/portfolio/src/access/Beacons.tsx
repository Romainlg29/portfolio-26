import { type FC, useCallback } from "react";
import { useIsFlying, useJetSide } from "@/camera";
import { pressJetButton } from "@/desk/buttonPresses";
import { navigate, useRoute } from "@/router";
import { beaconId, beaconsAt } from "./beaconSpots";
import { keysAt } from "./keys";
import { OUTLINE_NAMES } from "./outlineNames";
import { type OutlineName, useOutlines } from "./outlined";

const Beacon: FC<{ name: OutlineName }> = ({ name }) => {
  const route = useRoute();
  const isOutlined = useOutlines(
    ({ focused, hovered }) => focused === name || hovered === name,
  );
  const press = useCallback(() => {
    const key = keysAt(route).find(({ outline }) => outline === name);

    if (key?.does === "go") navigate(key.path);
    else if (key?.does === "press-button") pressJetButton();
  }, [route, name]);

  return (
    <button
      type="button"
      id={beaconId(name)}
      className={name === "canopy" ? "beacon is-named" : "beacon"}
      // The keyboard and screen readers have `AccessKeys`
      tabIndex={-1}
      hidden={isOutlined}
      onClick={press}
    >
      <span className="beacon-light" />
      {name === "canopy" && OUTLINE_NAMES.get(name)}
    </button>
  );
};

/**
 * A light that beats on each thing that can be pressed: a finger cannot hover to
 * find out. The canopy's has its name and is there for a mouse too, as nothing
 * else says that the jet can be sat in. `BeaconTracker` moves them.
 */
export const Beacons: FC = () => {
  const { station } = useRoute();
  const side = useJetSide((state) => state.side);
  const isFlying = useIsFlying((state) => state.isFlying);

  return isFlying ? null : (
    <div className="beacons" aria-hidden>
      {beaconsAt(station, side).map((name) => (
        <Beacon key={name} name={name} />
      ))}
    </div>
  );
};
