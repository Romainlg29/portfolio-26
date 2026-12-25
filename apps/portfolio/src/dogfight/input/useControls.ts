import * as z from "zod/mini";
import { create } from "zustand";
import {
  bind,
  type Bindings,
  canBind,
  type Command,
  commands,
  defaultBindings,
  MOST_CODES,
  unbind,
} from "./bindings";

const STORAGE_KEY = "dogfight-controls";

const code = z.string().check(z.refine(canBind));
const codes = z.array(code).check(z.maxLength(MOST_CODES));

// Named so, as it is no promise's
const { catch: orElse } = z;

/** Read piece by piece: one that is spoilt or missing is as at first. */
const saved = z.object({
  bindings: orElse(z.partialRecord(z.enum(commands), codes), {}),
  /** Else a drag down looks down */
  isLookUpInverted: orElse(z.boolean(), false),
  /** Else a drag to the right pulls the picture there */
  isLookAsideInverted: orElse(z.boolean(), false),
});

export type ControlSettings = Omit<z.infer<typeof saved>, "bindings"> & {
  bindings: Bindings;
};

/** Reads what was kept of a visit before, which anything may have written. */
export const parseControls = (text: string | null): ControlSettings => {
  let kept: unknown = {};

  try {
    kept = JSON.parse(text ?? "{}");
  } catch {
    // As at first
  }

  const { data = z.parse(saved, {}) } = z.safeParse(saved, kept);

  return { ...data, bindings: { ...defaultBindings, ...data.bindings } };
};

/** A browser can refuse its storage: the choice is then for this visit. */
const readSaved = (): ControlSettings => {
  try {
    return parseControls(localStorage.getItem(STORAGE_KEY));
  } catch {
    return parseControls(null);
  }
};

type ControlsState = ControlSettings & {
  /** Puts a command on a key, and takes off it what was there */
  bind: (command: Command, code: string, place: number) => void;
  unbind: (command: Command, code: string) => void;
  /** All as at first */
  reset: () => void;
};

/** How the visitor flies, kept between visits. */
export const useControls = create<ControlsState>()((set) => ({
  ...readSaved(),
  bind: (command, code, place) =>
    set(({ bindings }) => ({
      bindings: bind(bindings, command, { code, place }),
    })),
  unbind: (command, code) =>
    set(({ bindings }) => ({ bindings: unbind(bindings, command, code) })),
  reset: () => set(parseControls(null)),
}));

useControls.subscribe(({ bindings, isLookUpInverted, isLookAsideInverted }) => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ bindings, isLookUpInverted, isLookAsideInverted }),
    );
  } catch {
    // Kept for this visit only
  }
});
