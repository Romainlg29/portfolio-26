import { type FC, useCallback, useEffect } from "react";
import { useIsFlying, useJetSide } from "@/camera";
import { type HardpointId, hardpoints, useLoadout } from "./hardpoints";
import { describeLabel, nameOfLabel } from "./hardpoints/labels";
import { markedAt } from "./hardpoints/markers";
import { type LabelId, markerId, useLabels } from "./hardpoints/useLabels";
import { pressLabel } from "./labelActions";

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

/** A point on what it names, which is told only while it is pointed at. */
const Marker: FC<{ id: LabelId }> = ({ id }) => {
  const isChosen = useLabels((state) => state.choosing === id);
  const carried = useLoadout(({ assignment }) => describeLabel(assignment, id));
  const press = useCallback(() => pressLabel(id), [id]);

  return (
    <button
      type="button"
      id={markerId(id)}
      className="hardpoint"
      aria-expanded={id === "bay" ? undefined : isChosen}
      aria-label={`${nameOfLabel(id)}: ${carried}`}
      onClick={press}
    >
      <span className="hardpoint-name">
        <span>{nameOfLabel(id)}</span>
        <strong>{carried}</strong>
      </span>
    </button>
  );
};

/**
 * The jet's hardpoints marked on it, each named one at a time. See
 * `HardpointAnchors` for where they go.
 */
export const HardpointLabels: FC = () => {
  const side = useJetSide((state) => state.side);
  const isFlying = useIsFlying((state) => state.isFlying);

  useHardpointKeys();

  return isFlying ? null : <Markers key={side} ids={markedAt(side)} />;
};

/** Tells the scene they are there to be placed, each time they are new. */
const Markers: FC<{ ids: readonly LabelId[] }> = ({ ids }) => {
  const reportLabels = useLabels((state) => state.reportLabels);

  useEffect(() => {
    reportLabels(true);

    return () => reportLabels(false);
  }, [reportLabels]);

  return (
    <div className="hardpoints">
      {ids.map((id) => (
        <Marker key={id} id={id} />
      ))}
    </div>
  );
};
