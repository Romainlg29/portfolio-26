import { Quaternion, Vector3 } from "three";

export const [TRIGGER, GRIP, STICK, LOWER, UPPER] = [0, 1, 3, 4, 5] as const;

/** One controller, as the headset's browser describes it. */
export const createHand = (handedness: "left" | "right") => {
  const buttons = Array.from({ length: 6 }, () => ({ value: 0 }));
  const axes = [0, 0, 0, 0];
  const hand = {
    place: new Vector3(),
    attitude: new Quaternion(),
    isTracked: true,
    isTaken: false,
    get isSqueezed() {
      return buttons[GRIP]!.value > 0.5;
    },
    source: { handedness, gamepad: { buttons, axes } } as unknown,
  };

  return {
    hand: hand as unknown as {
      place: Vector3;
      attitude: Quaternion;
      isTracked: boolean;
      isTaken: boolean;
      isSqueezed: boolean;
      source: XRInputSource | null;
    },
    press: (button: number, value = 1) => {
      buttons[button]!.value = value;
    },
    tilt: (across: number, down: number) => {
      axes[2] = across;
      axes[3] = down;
    },
  };
};
