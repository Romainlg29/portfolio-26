import { useEffect } from "react";
import type { Staging } from "./Staging";
import { useAct } from "./useAct";

/** What leaves the page as it is: the focus goes on, a shortcut is a browser's. */
const isForOthers = ({ key, ctrlKey, metaKey, altKey }: KeyboardEvent) =>
  ctrlKey ||
  metaKey ||
  altKey ||
  ["Tab", "Shift", "Control", "Meta", "Alt"].includes(key);

/** While an act goes on, a press or a key takes the visitor to its end. */
export const useSkip = (staging: Staging): void => {
  const isActing = useAct(({ act }) => act !== null);

  useEffect(() => {
    if (!isActing) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (isForOthers(event)) return;

      // The key that began it may still be down
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) staging.skip();
    };
    const onPointerDown = (event: PointerEvent) => {
      const { localName } = event.target as Element;

      // A button does its own, which ends the act its own way
      if (localName !== "canvas") return;

      event.stopPropagation();
      staging.skip();
    };

    addEventListener("keydown", onKeyDown, true);
    addEventListener("pointerdown", onPointerDown, true);

    return () => {
      removeEventListener("keydown", onKeyDown, true);
      removeEventListener("pointerdown", onPointerDown, true);
    };
  }, [isActing, staging]);
};
