import { type FC, useCallback, useRef } from "react";
import { focusFirst, Picker } from "@/shell/Picker";
import {
  type HardpointId,
  hardpointOf,
  type Load,
  useLoadout,
} from "./hardpoints";
import { useLabels } from "./hardpoints/useLabels";
import { massWords, nameInRow, rowsAt } from "./hardpoints/labels";
import { hangAt } from "./labelActions";

const StoreOption: FC<{
  id: HardpointId;
  load: Load | null;
}> = ({ id, load }) => {
  const choice = load?.id ?? null;
  const isOn = useLoadout(
    ({ assignment }) => (assignment[id] ?? null) === choice,
  );
  const hang = useCallback(() => hangAt(id, choice), [id, choice]);

  if (load === null) {
    return (
      <button
        type="button"
        ref={isOn ? focusFirst : undefined}
        aria-pressed={isOn}
        onClick={hang}
      >
        Nothing
      </button>
    );
  }

  const mass = massWords(load);

  return (
    <button
      type="button"
      ref={isOn ? focusFirst : undefined}
      aria-pressed={isOn}
      aria-label={`${load.name}, ${mass}`}
      onClick={hang}
    >
      {nameInRow(load)}
      <small>{mass}</small>
    </button>
  );
};

const Options: FC<{ id: HardpointId }> = ({ id }) => (
  <div className="store-rows">
    <StoreOption id={id} load={null} />
    {rowsAt(id).map((row) => (
      <div key={row[0]!.kind} className="store-choice-row">
        {row.map((load) => (
          <StoreOption key={load.id} id={id} load={load} />
        ))}
      </div>
    ))}
  </div>
);

const close = (): void => useLabels.getState().choose(null);

/** What fits on the hardpoint that was pressed, on its label or in the list. */
export const StoreChoice: FC = () => {
  const choosing = useLabels((state) => state.choosing);
  const last = useRef(choosing);

  // It is still read while its sheet goes down
  if (choosing !== null) last.current = choosing;

  const id = last.current;

  return (
    <Picker
      className="store-choice"
      isOpen={choosing !== null}
      title={id === null ? "" : hardpointOf(id).name}
      onClose={close}
    >
      {id !== null && <Options key={id} id={id} />}
    </Picker>
  );
};
