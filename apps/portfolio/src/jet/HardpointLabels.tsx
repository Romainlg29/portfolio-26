import { type FC, useCallback, useEffect, useMemo } from "react";
import {
  carriedBy,
  describeAt,
  type HardpointId,
  hardpointOf,
  hardpoints,
  useLoadout,
} from "./hardpoints";
import type { LabelPlace } from "./hardpoints/labelLayout";
import {
  isNarrow,
  labelSizeFor,
  lineId,
  markId,
  useLabels,
} from "./hardpoints/useLabels";
import { useJetSettings } from "./settings";

/** What takes a number itself; a switch or a slider has no use for one. */
const FIELDS = "input[type=text], select, textarea";

/** The keys 1 to 9 then 0, one for each hardpoint in their order. */
const hardpointOfKey = ({ key }: KeyboardEvent): HardpointId | null =>
  /^\d$/.test(key) ? (hardpoints[(Number(key) + 9) % 10]?.id ?? null) : null;

const useHardpointKeys = (): void => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as Element | null;
      const id = hardpointOfKey(event);

      if (id === null || event.ctrlKey || event.metaKey || event.altKey) return;
      if (target?.closest?.(FIELDS)) return;

      useLabels.getState().choose(id);
    };

    addEventListener("keydown", onKeyDown);

    return () => removeEventListener("keydown", onKeyDown);
  }, []);
};

const HardpointName: FC<{ id: HardpointId }> = ({ id }) => {
  const carried = useLoadout(({ assignment }) => describeAt(assignment, id));

  return (
    <>
      <span>{hardpointOf(id).name}</span>
      <strong>
        {isNarrow(innerWidth) ? carried.replace(" missile", "") : carried}
      </strong>
    </>
  );
};

/** The bay as one, from where what each of its places holds is not seen. */
const BayName: FC = () => {
  const count = useLoadout(
    ({ assignment }) => carriedBy(assignment, "bay").length,
  );

  return (
    <>
      <span>Weapon bay</span>
      <strong>{count === 0 ? "Empty" : `${count} inside`}</strong>
    </>
  );
};

const Label: FC<{ place: LabelPlace }> = ({ place: { id, left, top } }) => {
  const isBay = id === "bay";
  const openBay = useJetSettings((state) => state.showBay);
  const choose = useLabels((state) => state.choose);
  const isChosen = useLabels((state) => state.choosing === id);
  const style = useMemo(
    () => ({ left, top, ...labelSizeFor(innerWidth) }),
    [left, top],
  );
  const press = useCallback(() => {
    if (isBay) openBay();
    else choose(id as HardpointId);
  }, [isBay, openBay, choose, id]);

  return (
    <button
      type="button"
      className="hardpoint"
      style={style}
      aria-expanded={isBay ? undefined : isChosen}
      onClick={press}
    >
      {isBay ? <BayName /> : <HardpointName id={id as HardpointId} />}
    </button>
  );
};

/** From a label to its hardpoint, both ends of which the scene moves. */
const Line: FC<{ id: string }> = ({ id }) => (
  <g>
    <line id={lineId(id)} />
    <rect id={markId(id)} x={-3} y={-3} width={6} height={6} />
  </g>
);

/**
 * The jet's hardpoints named over it, a line from each to what it carries.
 * See `HardpointAnchors` for where they go.
 */
export const HardpointLabels: FC = () => {
  const places = useLabels((state) => state.places);
  const reportPanels = useLabels((state) => state.reportPanels);

  useHardpointKeys();
  useEffect(() => {
    reportPanels(true);

    return () => reportPanels(false);
  }, [reportPanels]);

  return (
    <div className="hardpoints">
      <svg aria-hidden>
        {places.map((place) => (
          <Line key={place.id} id={place.id} />
        ))}
      </svg>
      {places.map((place) => (
        <Label key={place.id} place={place} />
      ))}
    </div>
  );
};
