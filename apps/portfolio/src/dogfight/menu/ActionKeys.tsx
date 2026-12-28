import { type ComponentProps, type FC, useCallback } from "react";
import type { Dogfight } from "../combat/Dogfight";
import { useMissileWatch } from "../combat/useMissileWatch";
import { TouchKey } from "./TouchKey";
import { useTouchKeys } from "./useTouchKeys";

type TouchProps = { dogfight: Dogfight };

type ActionKeyProps = TouchProps & {
  action:
    | "launch"
    | "releaseDecoy"
    | "releaseChaff"
    | "putOutFire"
    | "lookAtFoe"
    | "lock"
    | "nextTarget";
} & Pick<
    ComponentProps<typeof TouchKey>,
    "label" | "picture" | "state" | "count" | "isOn" | "progress"
  >;

const ActionKey: FC<ActionKeyProps> = ({ dogfight, action, ...look }) => {
  const press = useCallback(
    () => dogfight.combat.act(action),
    [dogfight, action],
  );

  return <TouchKey action={action} onPress={press} {...look} />;
};

const stateOf = (count: number): "loaded" | "empty" =>
  count > 0 ? "loaded" : "empty";

export const MissileKey: FC<TouchProps> = ({ dogfight }) => {
  const state = useTouchKeys((keys) => keys.missile);
  const count = useTouchKeys((keys) => keys.missiles);
  const weapon = useTouchKeys((keys) => keys.weapon);

  return (
    <ActionKey
      dogfight={dogfight}
      action="launch"
      label="Launch the missile"
      picture={weapon === "aam_long_range" ? "longMissile" : "shortMissile"}
      state={state}
      count={count}
    />
  );
};

export const LockKey: FC<TouchProps> = ({ dogfight }) => {
  const progress = useTouchKeys((keys) => keys.lockProgress);

  return (
    <ActionKey
      dogfight={dogfight}
      action="lock"
      label="Lock"
      picture="lock"
      isOn={progress >= 1}
      progress={progress}
    />
  );
};

/** Only there among many jets. Its place stays free. */
export const TargetKey: FC<TouchProps> = ({ dogfight }) => {
  const hasChoice = useTouchKeys((keys) => keys.hasChoice);

  if (!hasChoice) return null;

  return (
    <ActionKey
      dogfight={dogfight}
      action="nextTarget"
      label="Next target"
      picture="nextJet"
    />
  );
};

export const LookKey: FC<TouchProps> = ({ dogfight }) => {
  const isOnFoe = useTouchKeys((keys) => keys.isOnFoe);

  return (
    <ActionKey
      dogfight={dogfight}
      action="lookAtFoe"
      label="Look at the other jet"
      picture="look"
      isOn={isOnFoe}
    />
  );
};

export const FlaresKey: FC<TouchProps> = ({ dogfight }) => {
  const count = useTouchKeys((keys) => keys.flares);

  return (
    <ActionKey
      dogfight={dogfight}
      action="releaseDecoy"
      label="Flares"
      picture="flares"
      state={stateOf(count)}
      count={count}
    />
  );
};

export const ChaffKey: FC<TouchProps> = ({ dogfight }) => {
  const count = useTouchKeys((keys) => keys.chaff);

  return (
    <ActionKey
      dogfight={dogfight}
      action="releaseChaff"
      label="Chaff"
      picture="chaff"
      state={stateOf(count)}
      count={count}
    />
  );
};

/** Only there while an engine burns. It takes the engine with the fire. */
export const FireKey: FC<TouchProps> = ({ dogfight }) => {
  const isBurning = useTouchKeys((keys) => keys.isEngineBurning);

  if (!isBurning) return null;

  return (
    <ActionKey
      dogfight={dogfight}
      action="putOutFire"
      label="Put out the engine fire"
      picture="flame"
    />
  );
};

/** Only there while a missile flies, or is watched. Its place stays free. */
export const WatchKey: FC<TouchProps> = ({ dogfight }) => {
  const { canWatch, isWatching } = useMissileWatch();
  const press = useCallback(
    () => dogfight.combat.act("watchMissile"),
    [dogfight],
  );

  if (!canWatch && !isWatching) return null;

  return (
    <TouchKey
      action="watchMissile"
      label={isWatching ? "Back to the seat" : "Watch your missile"}
      picture={isWatching ? "seat" : "watch"}
      onPress={press}
    />
  );
};
