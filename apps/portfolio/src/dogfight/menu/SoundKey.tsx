import type { FC } from "react";
import { canSound, useSound } from "@/sound/useSound";

/** Turns the sound on and off, for the hangar too: it is one choice. */
export const SoundKey: FC = () => {
  const isOn = useSound((state) => state.isOn);
  const toggle = useSound((state) => state.toggle);

  return canSound() ? (
    <p>
      <button
        type="button"
        className="word"
        aria-pressed={isOn}
        onClick={toggle}
      >
        Sound {isOn ? "on" : "off"}
      </button>
    </p>
  ) : null;
};
