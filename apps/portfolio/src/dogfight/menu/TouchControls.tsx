import {
  type CSSProperties,
  type FC,
  type PointerEvent,
  useCallback,
  useMemo,
  useRef,
  useState,
} from "react";
import { TOUCH_DRAG_PIXELS } from "@/access/touches";
import type { Dogfight } from "../combat/Dogfight";
import { useDogfight } from "../combat/useDogfight";
import { useMissileWatch } from "../combat/useMissileWatch";
import { FULL_THROTTLE } from "../input/PilotInput";
import { MoreDrawer } from "./MoreDrawer";

type TouchProps = { dogfight: Dogfight };

/** How far a thumb goes from where it came down for all of the stick. */
const REACH_PIXELS = 62;
const FIRST_LEVER = 0.9 / FULL_THROTTLE;

type DivPointer = PointerEvent<HTMLDivElement>;

const clamp = (value: number, least: number): number =>
  Math.min(Math.max(value, least), 1);

const hold = ({ currentTarget, pointerId }: PointerEvent): void =>
  currentTarget.setPointerCapture(pointerId);

/** Puts the ring where the thumb is. */
const placeRing = ({ currentTarget, clientX, clientY }: DivPointer): void => {
  const { left, top } = currentTarget.getBoundingClientRect();

  currentTarget.style.setProperty("--x", `${clientX - left}px`);
  currentTarget.style.setProperty("--y", `${clientY - top}px`);
};

/** The stick is wherever the left thumb comes down. */
const Stick: FC<TouchProps> = ({ dogfight: { touch, hand } }) => {
  const isDragged = useRef(false);
  const knob = useRef<HTMLSpanElement>(null);
  const start = useRef<{ x: number; y: number } | null>(null);

  const move = useCallback(
    (right: number, down: number) => {
      touch.stick.right = right;
      touch.stick.down = down;
      if (knob.current) {
        knob.current.style.translate = `${right * REACH_PIXELS}px ${down * REACH_PIXELS}px`;
      }
    },
    [touch],
  );
  const onDown = useCallback((event: DivPointer) => {
    hold(event);
    start.current = { x: event.clientX, y: event.clientY };
    isDragged.current = false;
    placeRing(event);
  }, []);
  const onMove = useCallback(
    ({ clientX, clientY }: PointerEvent) => {
      if (!start.current) return;

      const { x, y } = start.current;

      if (Math.hypot(clientX - x, clientY - y) > TOUCH_DRAG_PIXELS) {
        isDragged.current = true;
        // Nobody flies with their eyes on a screen
        hand.leanOut();
      }
      move(
        clamp((clientX - x) / REACH_PIXELS, -1),
        clamp((clientY - y) / REACH_PIXELS, -1),
      );
    },
    [move, hand],
  );
  const onUp = useCallback(
    ({ type }: PointerEvent) => {
      const place = start.current;

      start.current = null;
      move(0, 0);
      // The cockpit is under it, and a tap is meant for that
      if (type === "pointerup" && place && !isDragged.current) hand.tap(place);
    },
    [move, hand],
  );

  return (
    <div
      className="touch-stick"
      onPointerDown={onDown}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <span className="touch-ring">
        <span ref={knob} className="touch-knob" />
      </span>
    </div>
  );
};

/** The throttle at the edge: it stays where the thumb leaves it. */
const Lever: FC<TouchProps> = ({ dogfight: { combat } }) => {
  const [share, setShare] = useState(FIRST_LEVER);

  const onMove = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const { currentTarget, pointerId, clientY } = event;

      if (event.type === "pointerdown") hold(event);
      if (!currentTarget.hasPointerCapture(pointerId)) return;

      const { top, height } = currentTarget.getBoundingClientRect();
      const next = clamp(1 - (clientY - top) / height, 0);

      combat.input.lever.share = next;
      setShare(next);
    },
    [combat],
  );
  const style = useMemo(() => ({ "--share": share }) as CSSProperties, [share]);

  return (
    <div
      className="touch-lever"
      style={style}
      onPointerDown={onMove}
      onPointerMove={onMove}
    >
      <span />
    </div>
  );
};

type KeyProps = TouchProps & {
  name: string;
  action: "launch" | "releaseDecoy" | "releaseChaff" | "lookAtFoe" | "lock";
};

const ActionKey: FC<KeyProps> = ({ dogfight, name, action }) => {
  const press = useCallback(
    () => dogfight.combat.act(action),
    [dogfight, action],
  );

  return (
    <button
      type="button"
      className="touch-key"
      data-action={action}
      onPointerDown={press}
    >
      {name}
    </button>
  );
};

/** Only there while a missile flies, or is watched. */
const WatchKey: FC<TouchProps> = ({ dogfight }) => {
  const { canWatch, isWatching } = useMissileWatch();
  const press = useCallback(
    () => dogfight.combat.act("watchMissile"),
    [dogfight],
  );

  if (!canWatch && !isWatching) return null;

  return (
    <button
      type="button"
      className="touch-key"
      data-action="watchMissile"
      aria-label={isWatching ? "Back to the seat" : "Watch your missile"}
      onPointerDown={press}
    >
      {isWatching ? "Seat" : "Watch"}
    </button>
  );
};

const GunKey: FC<TouchProps> = ({ dogfight: { touch } }) => {
  const fire = useCallback(
    (event: PointerEvent) => {
      hold(event);
      touch.isFiring = true;
    },
    [touch],
  );
  const stop = useCallback(() => {
    touch.isFiring = false;
  }, [touch]);

  return (
    <button
      type="button"
      className="touch-key"
      data-action="gun"
      onPointerDown={fire}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      Gun
    </button>
  );
};

/** Stick, throttle and buttons under the thumbs, for a screen that is touched. */
export const TouchControls: FC<TouchProps> = ({ dogfight }) => {
  const isFlying = useDogfight(
    ({ stage, isPaused }) => stage === "fight" && !isPaused,
  );

  if (!isFlying) return null;

  return (
    <div className="touch">
      <Stick dogfight={dogfight} />
      <Lever dogfight={dogfight} />
      <div className="touch-keys">
        <WatchKey dogfight={dogfight} />
        <ActionKey dogfight={dogfight} name="Lock" action="lock" />
        <ActionKey dogfight={dogfight} name="Look" action="lookAtFoe" />
        <ActionKey dogfight={dogfight} name="Chaff" action="releaseChaff" />
        <ActionKey dogfight={dogfight} name="Flares" action="releaseDecoy" />
        <ActionKey dogfight={dogfight} name="Missile" action="launch" />
        <GunKey dogfight={dogfight} />
      </div>
      <MoreDrawer dogfight={dogfight} />
    </div>
  );
};
