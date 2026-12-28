import {
  type FC,
  type MouseEvent,
  type PointerEvent,
  useCallback,
  useMemo,
  useState,
} from "react";
import { TickSwitch } from "../haptics/TickSwitch";
import { feelPress } from "../haptics/vibration";
import type { KeyState } from "./readTouchKeys";
import { TouchPicture, type TouchPictureName } from "./TouchPicture";

type TouchKeyProps = {
  /** Which key it is: its size and its place are the styles' */
  action: string;
  /** What a press does, for who cannot see the picture */
  label: string;
  picture: TouchPictureName;
  state?: KeyState | undefined;
  /** How many are left, on what runs out */
  count?: number;
  /** For what is on or off */
  isOn?: boolean;
  /** From 0 to 1, how far it is on its way to be on */
  progress?: number;
  onPress: () => void;
  /** Until when it is held: without it a press does all of it */
  onLetGo?: () => void;
  /** Where a thumb that holds it goes, in pixels */
  onSlide?: (event: PointerEvent) => void;
};

const Progress: FC<{ share: number }> = ({ share }) => {
  const style = useMemo(() => ({ height: `${share * 100}%` }), [share]);

  return share > 0 && share < 1 ? (
    <span className="touch-progress" style={style} />
  ) : null;
};

/** Presses at once as the thumb comes down, and only once for each time. */
const useKeyPress = (onPress: () => void, onLetGo?: () => void) => {
  const [isPressed, setIsPressed] = useState(false);

  const onDown = useCallback(
    (event: PointerEvent) => {
      // It is let go of here, wherever the thumb has slid to
      event.currentTarget.setPointerCapture(event.pointerId);
      setIsPressed(true);
      feelPress();
      onPress();
    },
    [onPress],
  );
  const onUp = useCallback(() => {
    setIsPressed(false);
    onLetGo?.();
  }, [onLetGo]);
  // Only a keyboard or a reader clicks without a press before it
  const onClick = useCallback(
    ({ detail }: MouseEvent) => {
      if (detail !== 0) return;

      onPress();
      onLetGo?.();
    },
    [onPress, onLetGo],
  );

  return { isPressed, onDown, onUp, onClick };
};

/**
 * A key under a thumb. What is touched is larger than the face that is seen on
 * it, and hears the finger itself: on an iPhone a switch lies over the button.
 * A key that is slid on has none, as it would tick all along the way.
 */
export const TouchKey: FC<TouchKeyProps> = ({
  action,
  label,
  picture,
  state = "loaded",
  count,
  isOn,
  progress = 0,
  onPress,
  onLetGo,
  onSlide,
}) => {
  const { isPressed, onDown, onUp, onClick } = useKeyPress(onPress, onLetGo);

  return (
    <span
      className="touch-key"
      data-action={action}
      data-state={state}
      data-pressed={isPressed || undefined}
      data-on={isOn === true ? true : undefined}
      onPointerDown={onDown}
      onPointerMove={onSlide}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    >
      <button
        type="button"
        className="touch-key-button"
        aria-label={count === undefined ? label : `${label}, ${count} left`}
        aria-pressed={isOn}
        onClick={onClick}
      >
        <span className="touch-face">
          <Progress share={progress} />
          <TouchPicture name={picture} />
          {count === undefined ? null : <b>{count}</b>}
        </span>
      </button>
      {onSlide ? null : <TickSwitch />}
    </span>
  );
};
