import type { AnimationEvent, FC } from "react";
import { useShallow } from "zustand/react/shallow";
import { useButtonName } from "./buttonName";
import { labelId, pathId } from "./outlineIds";
import { OUTLINE_NAMES } from "./outlineNames";
import {
  type OutlineName,
  outlinesOf,
  traceOutlines,
  useOutlines,
} from "./outlined";

/** The first cue is over once its lines are gone. */
const endCue = ({ animationName }: AnimationEvent): void => {
  if (animationName === "outline-gone") traceOutlines([]);
};

const ButtonName: FC = () => useButtonName();

const Name: FC<{ name: OutlineName; isFocused: boolean }> = ({
  name,
  isFocused,
}) => (
  <p id={labelId(name)} className={isFocused ? "is-focused" : undefined}>
    {name === "button" ? <ButtonName /> : OUTLINE_NAMES.get(name)}
  </p>
);

/**
 * The lines and the names round what the keyboard or the mouse is on, over the
 * picture. `OutlineTracker` moves them; a screen reader has the buttons.
 */
export const Outlines: FC = () => {
  const names = useOutlines(useShallow(outlinesOf));
  const focused = useOutlines((state) => state.focused);
  const isCue = useOutlines((state) => state.traced.length > 0);

  if (names.length === 0) return null;

  return (
    <div
      className={isCue ? "outlines is-cue" : "outlines"}
      aria-hidden
      onAnimationEnd={endCue}
    >
      <svg>
        {names.map((name) => (
          <path
            key={name}
            id={pathId(name)}
            className={name === focused ? "is-focused" : undefined}
          />
        ))}
      </svg>
      {names.map((name) => (
        <Name key={name} name={name} isFocused={name === focused} />
      ))}
    </div>
  );
};
