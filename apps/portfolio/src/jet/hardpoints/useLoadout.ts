import { create } from "zustand";
import { type Assignment, assign, readAssignment } from "./assignment";
import type { HardpointId } from "./hardpoints";
import type { LoadId } from "./loads";
import { presetNamed } from "./presets";

const STORAGE_KEY = "jet-loadout";
const FIRST_PRESET = "air";

type Saved = { assignment: Assignment; arePylonsFitted: boolean };

type LoadoutState = Saved & {
  /** Hangs a load on a hardpoint, or takes it off with null */
  assign: (id: HardpointId, load: LoadId | null) => void;
  /** Hangs a whole preset, and takes the empty pylons off */
  load: (presetId: string) => void;
  togglePylons: () => void;
};

const first: Saved = {
  assignment: presetNamed(FIRST_PRESET).assignment,
  arePylonsFitted: false,
};

/** Reads what was kept of a visit before, which anything may have written. */
export const parseSaved = (text: string | null): Saved => {
  if (text === null) return first;

  try {
    const saved: unknown = JSON.parse(text);

    if (typeof saved !== "object" || saved === null) return first;
    if (!("assignment" in saved)) return first;

    return {
      assignment: readAssignment(saved.assignment),
      arePylonsFitted:
        "arePylonsFitted" in saved && saved.arePylonsFitted === true,
    };
  } catch {
    return first;
  }
};

/** A browser can refuse its storage: the jet is then loaded for this visit. */
const readSaved = (): Saved => {
  try {
    return parseSaved(localStorage.getItem(STORAGE_KEY));
  } catch {
    return first;
  }
};

const save = ({ assignment, arePylonsFitted }: Saved): void => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ assignment, arePylonsFitted }),
    );
  } catch {
    // Kept for this visit only
  }
};

/** What the jet carries, hardpoint by hardpoint, kept between visits. */
export const useLoadout = create<LoadoutState>()((set) => ({
  ...readSaved(),
  assign: (id, load) =>
    set(({ assignment }) => ({ assignment: assign(assignment, id, load) })),
  load: (presetId) =>
    set({
      assignment: presetNamed(presetId).assignment,
      arePylonsFitted: false,
    }),
  togglePylons: () =>
    set(({ arePylonsFitted }) => ({ arePylonsFitted: !arePylonsFitted })),
}));

useLoadout.subscribe(save);

/** Takes over what another page has written. */
export const rereadLoadout = (): void => useLoadout.setState(readSaved());

/** The hangar and the dogfight in its frame are two pages, of one jet. */
export const followLoadout = ({ key }: StorageEvent): void => {
  if (key === STORAGE_KEY) rereadLoadout();
};
