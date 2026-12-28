import { create } from "zustand";

const STORAGE_KEY = "sound";
const OFF = "off";

const readIsOn = (): boolean => {
  try {
    return localStorage.getItem(STORAGE_KEY) !== OFF;
  } catch {
    return true;
  }
};

/** Keeps the choice for the next visit, if the browser lets it. */
const remember = (isOn: boolean): void => {
  try {
    if (isOn) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, OFF);
  } catch {
    // It then lasts for this visit
  }
};

type Sound = { isOn: boolean; toggle: () => void };

/**
 * Whether the visitor wants the hangar's sound. They do until they say no, but
 * nothing is heard before their first press: browsers see to that.
 */
export const useSound = create<Sound>()((set, get) => ({
  isOn: readIsOn(),
  toggle: () => {
    const isOn = !get().isOn;

    remember(isOn);
    set({ isOn });
  },
}));

/** Follows the choice where it is made in the hangar's frame, or round it. */
export const followSound = ({ key }: StorageEvent): void => {
  if (key === STORAGE_KEY) useSound.setState({ isOn: readIsOn() });
};

/** Whether this browser can make any sound of its own. */
export const canSound = (): boolean => typeof AudioContext !== "undefined";
