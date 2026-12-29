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
import {
  defaultWays,
  type Way,
  type WayCommand,
  wayCommands,
  type Ways,
} from "./ways";
import {
  type ButtonDeeds,
  type Deeds,
  defaultWornBindings,
  isFlyable,
  isWornAction,
  MOST_DEEDS,
  share,
  swap,
  takeOff,
  type WornAction,
  type WornBindings,
  type WornButton,
  wornButtons,
  type WornPress,
} from "./wornBindings";

const STORAGE_KEY = "dogfight-controls";

export const MOUSE_SPEED = { least: 0.2, most: 3, step: 0.1 } as const;

const code = z.string().check(z.refine(canBind));
const codes = z.array(code).check(z.maxLength(MOST_CODES));
const way = z.enum(["hold", "toggle"]);
const wornAction = z.nullable(z.custom<WornAction>(isWornAction));
/** An older page kept one action for a press, or null */
const deeds = z.pipe(
  z.union([wornAction, z.array(z.custom<WornAction>(isWornAction))]),
  z.transform((kept): Deeds => {
    if (kept === null) return [];

    return typeof kept === "string"
      ? [kept]
      : [...new Set(kept)].slice(0, MOST_DEEDS);
  }),
);
const buttonDeeds = z.object({ tap: deeds, held: deeds });

// Named so, as it is no promise's
const { catch: orElse } = z;

/** Read piece by piece: one that is spoilt or missing is as at first. */
const saved = z.object({
  bindings: orElse(z.record(z.string(), z.unknown()), {}),
  ways: orElse(z.record(z.string(), z.unknown()), {}),
  worn: orElse(z.record(z.string(), z.unknown()), {}),
  mouseSpeed: orElse(
    z.number().check(z.gte(MOUSE_SPEED.least), z.lte(MOUSE_SPEED.most)),
    1,
  ),
  /** Else a mouse down looks down, and a finger pulls the picture */
  isLookUpInverted: orElse(z.boolean(), false),
  /** Else a mouse to the right looks right, and a finger pulls the picture */
  isLookAsideInverted: orElse(z.boolean(), false),
  /** Whether the flight computer helps to aim the gun */
  isGunAidOn: orElse(z.boolean(), true),
  /** Null until it is chosen: it is then as the system asks for motion */
  isVibrationOn: orElse(z.nullable(z.boolean()), null),
});

export type ControlSettings = Omit<
  z.infer<typeof saved>,
  "bindings" | "ways" | "worn"
> & {
  bindings: Bindings;
  /** Which commands last as long as their key is held */
  ways: Ways;
  /** What the buttons of a headset's controllers do */
  worn: WornBindings;
};

/**
 * A command that is spoilt, or that an older page did not have, is as at first:
 * but for the keys that the visitor has put something else on.
 */
const readBindings = (kept: Readonly<Record<string, unknown>>): Bindings => {
  const bindings: Record<Command, readonly string[]> = { ...defaultBindings };
  const chosen = new Map<Command, readonly string[]>();

  for (const command of commands) {
    const { data } = z.safeParse(codes, kept[command]);

    if (data) chosen.set(command, data);
  }

  const taken = new Set([...chosen.values()].flat());

  for (const command of commands) {
    bindings[command] =
      chosen.get(command) ??
      defaultBindings[command].filter((key) => !taken.has(key));
  }

  return bindings;
};

const readWays = (kept: Readonly<Record<string, unknown>>): Ways => {
  const ways: Record<WayCommand, Way> = { ...defaultWays };

  for (const command of wayCommands) {
    ways[command] = way.safeParse(kept[command]).data ?? ways[command];
  }

  return ways;
};

const isSame = (some: Deeds | undefined, others: Deeds): boolean =>
  some?.join() === others.join();

/**
 * Whether a page kept it that had no cursor on the screen yet: it kept all of the
 * buttons, changed or not. What it had on the left stick is what that did at first.
 */
const isBeforeCursor = (kept: Readonly<Record<string, unknown>>): boolean => {
  const { data } = buttonDeeds.safeParse(kept["left-stick"]);

  return (
    wornButtons.every((button) => button in kept) &&
    isSame(data?.tap, ["centerLook"]) &&
    isSame(data?.held, ["helmetMarks"])
  );
};

/** Only what was changed, for the rest to be as each page has it at first. */
const changedButtons = (worn: WornBindings): Partial<WornBindings> =>
  Object.fromEntries(
    wornButtons
      .filter((button) => {
        const { tap, held } = defaultWornBindings[button];

        return (
          !isSame(worn[button].tap, tap) || !isSame(worn[button].held, held)
        );
      })
      .map((button) => [button, worn[button]]),
  );

/** All as at first, if what is left of it could not fire the gun. */
const readWorn = (kept: Readonly<Record<string, unknown>>): WornBindings => {
  const worn: Record<WornButton, ButtonDeeds> = { ...defaultWornBindings };

  for (const button of wornButtons) {
    if (button === "left-stick" && isBeforeCursor(kept)) continue;
    worn[button] = buttonDeeds.safeParse(kept[button]).data ?? worn[button];
  }

  return isFlyable(worn) ? worn : defaultWornBindings;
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

  return {
    ...data,
    bindings: readBindings(data.bindings),
    ways: readWays(data.ways),
    worn: readWorn(data.worn),
  };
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
  /** Puts a command on a press, beside whatever else is on it */
  bind: (command: Command, code: string, place: number) => void;
  unbind: (command: Command, code: string) => void;
  chooseWay: (command: WayCommand, way: Way) => void;
  /** All as at first, but for a headset's buttons */
  reset: () => void;
  /** Has a button of a headset's controller do an action too, if it can */
  shareWorn: (press: WornPress, action: WornAction) => void;
  /** Has it do that alone, and what it did go to where that comes from */
  swapWorn: (press: WornPress, action: WornAction) => void;
  /** Has no button do it */
  takeOffWorn: (action: WornAction) => void;
  /** Those buttons as at first, and nothing else */
  resetWorn: () => void;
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
  chooseWay: (command, chosen) =>
    set(({ ways }) => ({ ways: { ...ways, [command]: chosen } })),
  reset: () => set(({ worn }) => ({ ...parseControls(null), worn })),
  shareWorn: (press, action) =>
    set(({ worn }) => ({ worn: share(worn, press, action) })),
  swapWorn: (press, action) =>
    set(({ worn }) => ({ worn: swap(worn, press, action) })),
  takeOffWorn: (action) => set(({ worn }) => ({ worn: takeOff(worn, action) })),
  resetWorn: () => set({ worn: defaultWornBindings }),
}));

useControls.subscribe((state) => {
  const {
    bindings,
    ways,
    worn,
    mouseSpeed,
    isLookUpInverted,
    isLookAsideInverted,
    isVibrationOn,
    isGunAidOn,
  } = state;

  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        bindings,
        ways,
        worn: changedButtons(worn),
        mouseSpeed,
        isLookUpInverted,
        isLookAsideInverted,
        isVibrationOn,
        isGunAidOn,
      }),
    );
  } catch {
    // Kept for this visit only
  }
});

/** Takes over what another page has written. */
export const rereadControls = (): void => useControls.setState(readSaved());
