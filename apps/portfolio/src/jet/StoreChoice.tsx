import { type FC, type RefObject, useCallback, useEffect, useRef } from "react";
import {
  fittingAt,
  type HardpointId,
  hardpointOf,
  type Load,
  loadOf,
  useLoadout,
} from "./hardpoints";
import { useLabels } from "./hardpoints/useLabels";
import { useJetSettings } from "./settings";

const StoreOption: FC<{
  id: HardpointId;
  load: Load | null;
  onChosen: () => void;
}> = ({ id, load, onChosen }) => {
  const choice = load?.id ?? null;
  const isOn = useLoadout(
    ({ assignment }) => (assignment[id] ?? null) === choice,
  );
  const assign = useLoadout((state) => state.assign);
  const hang = useCallback(() => {
    assign(id, choice);
    onChosen();
  }, [assign, id, choice, onChosen]);

  if (load === null) {
    return (
      <button type="button" aria-pressed={isOn} onClick={hang}>
        Nothing
      </button>
    );
  }

  const { name, count, massKilograms } = load;
  const mass = `${massKilograms.toLocaleString("en")} kg`;

  return (
    <button
      type="button"
      aria-pressed={isOn}
      aria-label={`${name}, ${mass}`}
      onClick={hang}
    >
      {count === 1 ? name : `×${count}`}
      <small>{mass}</small>
    </button>
  );
};

/** What fits on a hardpoint, a row for each kind of store: alone, then racks. */
const rowsAt = (id: HardpointId): readonly (readonly Load[])[] => {
  const rows = new Map<string, Load[]>();

  for (const load of fittingAt(id).map((fitting) => loadOf(fitting))) {
    rows.set(load.kind, [...(rows.get(load.kind) ?? []), load]);
  }

  return [...rows.values()];
};

/** Gives the focus to the choice, and back to what it was on after it. */
const useBorrowedFocus = (
  id: HardpointId,
): RefObject<HTMLDivElement | null> => {
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;

    box.current
      ?.querySelector<HTMLElement>("[aria-pressed='true']")
      ?.focus({ preventScroll: true });

    return () => before?.focus({ preventScroll: true });
  }, [id]);

  return box;
};

/** Escape shuts the choice, and is then not the way back from the jet. */
const useEscape = (
  box: RefObject<HTMLDivElement | null>,
  close: () => void,
): void => {
  useEffect(() => {
    const element = box.current;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;

      event.stopPropagation();
      close();
    };

    element?.addEventListener("keydown", onKeyDown);

    return () => element?.removeEventListener("keydown", onKeyDown);
  }, [box, close]);
};

const Choice: FC<{ id: HardpointId }> = ({ id }) => {
  const choose = useLabels((state) => state.choose);
  const { name, place } = hardpointOf(id);
  const isBayOpen = useJetSettings((state) => state.isBayOpen);
  const toggleBay = useJetSettings((state) => state.toggleBay);
  const box = useBorrowedFocus(id);
  const close = useCallback(() => choose(null), [choose]);
  const finish = useCallback(() => {
    // What is hung in the bay is seen: its doors open for it
    if (place === "bay" && !isBayOpen) toggleBay();
    close();
  }, [place, isBayOpen, toggleBay, close]);

  useEscape(box, close);

  return (
    <div
      ref={box}
      className="store-choice"
      role="dialog"
      aria-label={`What ${name} carries`}
      tabIndex={-1}
    >
      <h2>{name}</h2>
      <button type="button" className="store-choice-close" onClick={close}>
        Close
      </button>
      <StoreOption id={id} load={null} onChosen={finish} />
      {rowsAt(id).map((row) => (
        <div key={row[0]!.kind} className="store-choice-row">
          {row.map((load) => (
            <StoreOption key={load.id} id={id} load={load} onChosen={finish} />
          ))}
        </div>
      ))}
    </div>
  );
};

/** What fits on the hardpoint that was pressed, on its label or in the list. */
export const StoreChoice: FC = () => {
  const choosing = useLabels((state) => state.choosing);

  return choosing === null ? null : <Choice key={choosing} id={choosing} />;
};
