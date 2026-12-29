import { Button } from "glisse";
import { type FC, useEffect } from "react";
import { currentRoute } from "@/router";
import { Icon } from "@/shell/Icon";
import { player } from "./SoundPlayer";
import { canSound, useSound } from "./useSound";

const FIELDS = "input, select, textarea, [contenteditable]";

/** Whether a key is M by itself, and not a letter of what is being typed. */
const isSoundKey = (event: KeyboardEvent): boolean =>
  event.key.toLowerCase() === "m" &&
  !(event.repeat || event.ctrlKey || event.metaKey || event.altKey) &&
  // A console takes all that is typed there
  currentRoute().station !== "console" &&
  (event.target as Element | null)?.closest?.(FIELDS) == null;

const useSoundKey = (): void => {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (isSoundKey(event)) useSound.getState().toggle();
    };

    addEventListener("keydown", onKeyDown);

    return () => removeEventListener("keydown", onKeyDown);
  }, []);
};

const SOUND_ICON = <Icon name="sound" />;
const SILENCE_ICON = <Icon name="silence" />;

/** Turns the sound on and off. The hangar is heard while this is there. */
export const SoundKey: FC = () => {
  const isOn = useSound((state) => state.isOn);
  const toggle = useSound((state) => state.toggle);

  useEffect(() => player.start(), []);
  useSoundKey();

  return canSound() ? (
    <Button
      icon={isOn ? SOUND_ICON : SILENCE_ICON}
      title="Sound"
      aria-label="Sound"
      aria-pressed={isOn}
      aria-keyshortcuts="M"
      onClick={toggle}
    />
  ) : null;
};
