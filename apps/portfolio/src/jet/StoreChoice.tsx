import { type FC, type RefObject, useCallback, useEffect, useRef } from "react";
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
      <button type="button" aria-pressed={isOn} onClick={hang}>
        Nothing
      </button>
    );
  }

  const mass = massWords(load);

  return (
    <button
      type="button"
      aria-pressed={isOn}
      aria-label={`${load.name}, ${mass}`}
      onClick={hang}
    >
      {nameInRow(load)}
      <small>{mass}</small>
    </button>
  );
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
  const { name } = hardpointOf(id);
  const box = useBorrowedFocus(id);
  const close = useCallback(() => choose(null), [choose]);

  useEscape(box, close);

  return (
    <div
      ref={box}
      className="store-choice glass-sheet"
      role="dialog"
      aria-label={`What ${name} carries`}
      tabIndex={-1}
    >
      <h2>{name}</h2>
      <button type="button" className="store-choice-close" onClick={close}>
        Close
      </button>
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
};

/** What fits on the hardpoint that was pressed, on its label or in the list. */
export const StoreChoice: FC = () => {
  const choosing = useLabels((state) => state.choosing);

  return choosing === null ? null : <Choice key={choosing} id={choosing} />;
};
