import { type FC, useCallback } from "react";
import { type ClipSpeed, tellSpeed } from "../../clips/clipEdit";
import { useClip } from "../../clips/useClip";
import { ClipKey } from "./ClipKey";
import { Dial } from "./Dial";
import { changePart, type EditProps } from "./editing";

const STEPS_A_TIME = 20;
/** From a tenth of the speed that it was flown at to twice that. */
const SPEEDS: readonly number[] = Array.from(
  { length: 2 * STEPS_A_TIME - 1 },
  (_none, i) => (i + 2) / STEPS_A_TIME,
);

const isMain = (speed: number): boolean => (speed * STEPS_A_TIME) % 5 === 0;

/** How fast the part that is seen goes by. */
export const SpeedTray: FC<EditProps> = ({ clips, edit }) => {
  const place = useClip((state) => state.place);
  const { speed } = edit.parts[place]!;
  const isAuto = speed === "kills";
  const turn = useCallback(
    (wanted: ClipSpeed) => changePart(clips, { speed: wanted }, "speed"),
    [clips],
  );
  const settle = useCallback(() => clips.settle(), [clips]);
  const toggle = useCallback(() => {
    turn(isAuto ? 1 : "kills");
    settle();
  }, [turn, settle, isAuto]);

  return (
    <>
      <div className="cut-line" data-middle>
        <ClipKey
          icon="auto"
          title="Slow only round a kill"
          isOn={isAuto}
          onPress={toggle}
        >
          Slow at Kill
        </ClipKey>
        <b className="cut-value">{isAuto ? "Auto" : tellSpeed(speed)}</b>
      </div>
      <Dial
        name="Speed"
        values={SPEEDS}
        value={isAuto ? 1 : speed}
        usual={1}
        isMain={isMain}
        tell={tellSpeed}
        onTurn={turn}
        onDone={settle}
      />
    </>
  );
};
