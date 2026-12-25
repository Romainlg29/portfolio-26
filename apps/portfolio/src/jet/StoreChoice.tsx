import { type FC, type RefObject, useCallback, useEffect, useRef } from "react";
import {
  fittingAt,
  type HardpointId,
  hardpointOf,
  type StoreKind,
  storeOf,
  useLoadout,
} from "./hardpoints";
import { useLabels } from "./hardpoints/useLabels";
import { useJetSettings } from "./settings";

const EMPTY_ROW = "none";

const StoreOption: FC<{
  id: HardpointId;
  kind: StoreKind | null;
  onChosen: () => void;
}> = ({ id, kind, onChosen }) => {
  const isOn = useLoadout(
    ({ assignment }) => (assignment[id] ?? null) === kind,
  );
  const assign = useLoadout((state) => state.assign);
  const hang = useCallback(() => {
    assign(id, kind);
    onChosen();
  }, [assign, id, kind, onChosen]);

  return (
    <button type="button" aria-pressed={isOn} onClick={hang}>
      {kind === null ? "Nothing" : storeOf(kind).name}
      {kind !== null && (
        <small>{storeOf(kind).massKilograms.toLocaleString("en")} kg</small>
      )}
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
      {[null, ...fittingAt(id)].map((kind) => (
        <StoreOption
          key={kind ?? EMPTY_ROW}
          id={id}
          kind={kind}
          onChosen={finish}
        />
      ))}
    </div>
  );
};

/** What fits on the hardpoint that was pressed, on its label or in the list. */
export const StoreChoice: FC = () => {
  const choosing = useLabels((state) => state.choosing);

  return choosing === null ? null : <Choice key={choosing} id={choosing} />;
};
