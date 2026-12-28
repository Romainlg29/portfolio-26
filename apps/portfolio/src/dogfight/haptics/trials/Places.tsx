import { useInstance } from "@aeronautic/core/react";
import {
  type FC,
  type PointerEvent,
  type SyntheticEvent,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { FEELS } from "../feels";
import { holdTicks } from "../holdTicks";
import { tapTicks } from "../tapTicks";
import { tell, type Trial } from "./log";

/** How often a pretended hit comes. */
const HIT_MILLISECONDS = 2000;
/** Longer than anybody holds on. */
const STEADY = [600_000];
const OLD_SWITCH = { switch: "" };

type PlaceProps = {
  trial: Trial;
  /** Whether an unseen switch goes along with the thumb */
  isTicking?: boolean;
  /** What is felt while a thumb is down */
  feel?: "steady" | "hits";
  name: string;
};

const useTold = (trial: Trial) =>
  useCallback(({ type }: SyntheticEvent) => tell(trial.number, type), [trial]);

/** Stands for the stick: it holds the finger the same way. */
export const Pad: FC<PlaceProps> = ({
  trial,
  isTicking = false,
  feel,
  name,
}) => {
  const timer = useRef<ReturnType<typeof setInterval>>(undefined);
  const told = useTold(trial);
  const attach = useCallback(
    (host: HTMLElement | null) =>
      host ? holdTicks(host, trial.takeHold) : undefined,
    [trial],
  );
  const down = useCallback(
    (event: PointerEvent) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      told(event);
      clearInterval(timer.current);
      if (feel === "steady") trial.play(STEADY);
      if (feel === "hits") {
        timer.current = setInterval(
          () => trial.play(FEELS.struck.pattern),
          HIT_MILLISECONDS,
        );
      }
    },
    [feel, told, trial],
  );
  const up = useCallback(
    (event: PointerEvent) => {
      told(event);
      clearInterval(timer.current);
      if (feel) trial.play([]);
    },
    [feel, told, trial],
  );

  useEffect(() => () => clearInterval(timer.current), []);

  return (
    <div
      className="trial-pad"
      onPointerDown={down}
      onPointerMove={told}
      onPointerUp={up}
      onPointerCancel={up}
    >
      {name}
      {isTicking ? <span ref={attach} /> : null}
    </div>
  );
};

type KeyProps = { trial: Trial; isOld?: boolean; isLate?: boolean };

/** A key of the flight's. The old one has a switch right under the finger. */
export const Key: FC<KeyProps> = ({ trial, isOld = false, isLate = false }) => {
  const told = useTold(trial);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const down = useCallback(
    (event: PointerEvent) => {
      event.currentTarget.setPointerCapture(event.pointerId);
      told(event);
      if (!isOld && !isLate) trial.play(FEELS.press.pattern);
    },
    [isOld, isLate, told, trial],
  );
  const up = useCallback(
    (event: PointerEvent) => {
      told(event);
      if (!isLate) return;

      clearTimeout(timer.current);
      timer.current = setTimeout(
        () => trial.play(FEELS.struck.pattern),
        HIT_MILLISECONDS,
      );
    },
    [isLate, told, trial],
  );

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <div
      className="trial-key"
      onPointerDown={down}
      onPointerUp={up}
      onPointerCancel={up}
      onTouchEnd={told}
      onChange={told}
    >
      Tap
      {isOld ? (
        <input
          type="checkbox"
          className="trial-switch"
          tabIndex={-1}
          aria-hidden
          {...OLD_SWITCH}
        />
      ) : null}
    </div>
  );
};

/** What is in it ticks for a moment after a tap. */
export const useTapTicks = (trial: Trial, isOn: boolean) =>
  useInstance(
    () => (host: HTMLElement | null) =>
      host && isOn ? tapTicks(host, trial.takeTap) : undefined,
    [trial, isOn],
  );
