import { Button } from "glisse";
import { type FC, useCallback, useEffect } from "react";
import { useLook } from "@/deck/useLook";
import {
  type ArrangeKey,
  describeSubject,
  readArrangeKeys,
} from "../hud/arrange/arrangeKeys";
import type { Arranger } from "../hud/arrange/Arranger";
import { stopArranging, useArranging } from "../hud/arrange/useArranging";

/** How far an arrow key moves something, in pixels. */
const NUDGE_PIXELS = 4;
const FAR_PIXELS = 24;

const ARROWS: ReadonlyMap<string, readonly [right: number, down: number]> =
  new Map([
    ["ArrowLeft", [-1, 0]],
    ["ArrowRight", [1, 0]],
    ["ArrowUp", [0, -1]],
    ["ArrowDown", [0, 1]],
  ]);

const Key: FC<{ arrangeKey: ArrangeKey }> = ({
  arrangeKey: { id, name, press },
}) => (
  <Button className={id === "done" ? "key main" : "key"} onClick={press}>
    {name}
  </Button>
);

/** Before the jet's own keys hear of it: Escape would go back to the fight. */
const useArrows = (arranger: Arranger): void => {
  useEffect(() => {
    const listening = new AbortController();

    addEventListener(
      "keydown",
      (event) => {
        const arrow = ARROWS.get(event.key);

        if (event.key === "Escape") stopArranging();
        else if (arrow) {
          const pixels = event.shiftKey ? FAR_PIXELS : NUDGE_PIXELS;
          const [right, down] = arrow;

          arranger.nudge(
            useArranging.getState().subject,
            right * pixels,
            down * pixels,
          );
        } else return;

        event.preventDefault();
        event.stopImmediatePropagation();
      },
      { capture: true, signal: listening.signal },
    );

    return () => listening.abort();
  }, [arranger]);
};

const Bar: FC<{ arranger: Arranger }> = ({ arranger }) => {
  useArranging();
  useLook();
  useArrows(arranger);

  const pointNowhere = useCallback(() => {
    arranger.pointed = [];
  }, [arranger]);

  return (
    <div
      className="arrange-bar glass-sheet"
      role="group"
      aria-label="Helmet display"
      onPointerEnter={pointNowhere}
    >
      <p role="status">{describeSubject()}</p>
      {readArrangeKeys().map((key) => (
        <Key key={key.id} arrangeKey={key} />
      ))}
    </div>
  );
};

/** What there is to do with the display while the pilot lays it out. */
export const ArrangeBar: FC<{ arranger: Arranger }> = ({ arranger }) => {
  const isOn = useArranging((state) => state.isOn);

  return isOn ? <Bar arranger={arranger} /> : null;
};
