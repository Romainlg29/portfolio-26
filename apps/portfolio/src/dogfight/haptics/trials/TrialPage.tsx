import { useInstance } from "@aeronautic/core/react";
import type { FC } from "react";
import { isCalm } from "@/scene/isCalm";
import { canTick, canVibrate, isVibrationOn } from "../vibration";
import { Trial, useCounts } from "./log";
import { Key, Pad, useTapTicks } from "./Places";
import "./trials.css";

type Row = Readonly<{
  text: string;
  /** What is there to hold */
  pad?: "plain" | "steady" | "hits" | "ticking";
  key?: "old" | "tap" | "late";
}>;

/** In the order they are numbered. */
const ROWS: readonly Row[] = [
  { text: "The key as it was. Tap it.", key: "old" },
  { text: "The new way for a tap. Tap it.", key: "tap" },
  {
    text: "Hold still on the left, tap on the right.",
    pad: "plain",
    key: "tap",
  },
  { text: "Drag round: a steady buzz.", pad: "steady" },
  { text: "Hold still: a hit every 2 seconds.", pad: "hits" },
  { text: "Keep moving: a hit every 2 seconds.", pad: "hits" },
  { text: "Tap, let go: a hit 2 seconds later.", key: "late" },
  {
    text: "Keep moving on the left, tap on the right.",
    pad: "ticking",
    key: "tap",
  },
];

const yesOrNo = (is: boolean): string => (is ? "yes" : "no");

const Told: FC<{ number: number }> = ({ number }) => {
  const count = useCounts((counts) => counts[number]);

  return (
    <output>
      Ticks asked: {count?.hold ?? 0} by moving, {count?.tap ?? 0} by a tap.{" "}
      {count?.events}
    </output>
  );
};

const TrialRow: FC<{ row: Row; number: number }> = ({ row, number }) => {
  const trial = useInstance(() => new Trial(number), [number]);
  const attach = useTapTicks(trial, row.key === "tap" || row.key === "late");
  const { text, pad, key } = row;

  return (
    <li ref={attach}>
      <p>
        <b>{number}</b> {text}
      </p>
      <div className="trial-places">
        {pad ? (
          <Pad
            trial={trial}
            name="Hold"
            isTicking={pad !== "plain"}
            feel={pad === "steady" || pad === "hits" ? pad : undefined}
          />
        ) : null}
        {key ? (
          <Key trial={trial} isOld={key === "old"} isLate={key === "late"} />
        ) : null}
      </div>
      <Told number={number} />
    </li>
  );
};

/** Each way to have an iPhone tick, to be felt by who holds one: `?ticks`. */
export const TrialPage: FC = () => (
  <main className="trials">
    <h1>Which ones do you feel?</h1>
    <p>
      Can tick: {yesOrNo(canTick())}. Can vibrate: {yesOrNo(canVibrate())}. Less
      motion asked for: {yesOrNo(isCalm())}. Vibration in the flight:{" "}
      {isVibrationOn() ? "on" : "off"}.
    </p>
    <ol>
      {ROWS.map((row, place) => (
        <TrialRow key={row.text} row={row} number={place + 1} />
      ))}
    </ol>
  </main>
);
