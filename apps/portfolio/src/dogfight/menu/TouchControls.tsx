import type { FC, MouseEvent, PointerEvent } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { TapTicks } from "../haptics/TouchTicks";
import { useVibration } from "../haptics/useVibration";
import {
  ChaffKey,
  FireKey,
  FlaresKey,
  LockKey,
  LookKey,
  MissileKey,
  TargetKey,
  WatchKey,
} from "./ActionKeys";
import { GunKey } from "./GunKey";
import { MoreDrawer } from "./MoreDrawer";
import { nearestKey } from "./nearestKey";
import { TouchLever } from "./TouchLever";
import { TouchStick } from "./TouchStick";
import { useTouchKeys, useTouchKeysReader } from "./useTouchKeys";

type TouchProps = { dogfight: Dogfight };

/** As far from a key as a thumb is still taken to mean it. */
const NEAR_PIXELS = 18;

/** Gives a thumb that came down between the keys to the nearest of them. */
const passOn = ({ currentTarget, nativeEvent }: PointerEvent): void => {
  const keys = [
    ...(currentTarget.parentElement?.querySelectorAll(".touch-key") ?? []),
  ];
  const places = keys.map((key) => {
    const { left, top, width } = key.getBoundingClientRect();

    return { x: left + width / 2, y: top + width / 2, reach: width / 2 };
  });
  const { clientX: x, clientY: y } = nativeEvent;

  // The key then holds the thumb as if it had come down there
  keys[nearestKey({ x, y }, places, NEAR_PIXELS)]?.dispatchEvent(
    new globalThis.PointerEvent("pointerdown", nativeEvent),
  );
};

const stopMenu = (event: MouseEvent): void => event.preventDefault();

/** What launches a missile, and what draws one off. */
const MissileKeys: FC<TouchProps> = ({ dogfight }) => (
  <>
    <span className="touch-row" />
    <ChaffKey dogfight={dogfight} />
    <LockKey dogfight={dogfight} />
    <FlaresKey dogfight={dogfight} />
    <MissileKey dogfight={dogfight} />
  </>
);

/** Stick, throttle and buttons under the thumbs, for a screen that is touched. */
const Controls: FC<TouchProps> = ({ dogfight }) => {
  useTouchKeysReader(dogfight);

  const hasMissiles = useTouchKeys(({ isGunsOnly }) => !isGunsOnly);

  return (
    <div className="touch" onContextMenu={stopMenu}>
      <TouchStick dogfight={dogfight} />
      <TouchLever dogfight={dogfight} />
      <div className="touch-keys">
        {/* A thumb between two keys presses nothing of the cockpit's */}
        <span className="touch-plate" onPointerDown={passOn} />
        {hasMissiles ? <MissileKeys dogfight={dogfight} /> : null}
        <FireKey dogfight={dogfight} />
        <WatchKey dogfight={dogfight} />
        <TargetKey dogfight={dogfight} />
        <LookKey dogfight={dogfight} />
        <GunKey dogfight={dogfight} />
      </div>
      <MoreDrawer dogfight={dogfight} />
      <TapTicks />
    </div>
  );
};

export const TouchControls: FC<TouchProps> = ({ dogfight }) => {
  const isFlying = useDogfight(
    ({ stage, isPaused, isOut }) => stage === "fight" && !isPaused && !isOut,
  );

  // The crash is felt after the last key is gone
  useVibration(dogfight.combat);

  return isFlying ? <Controls dogfight={dogfight} /> : null;
};
