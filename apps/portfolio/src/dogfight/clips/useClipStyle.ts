import * as z from "zod/mini";
import { create } from "zustand";
import { MOTIONS } from "./clipEdit";
import { SHAPES } from "./clipPicture";

const STORAGE_KEY = "dogfight-clip-style";

// Named so, as it is no promise's
const { catch: orElse } = z;

const saved = z.object({
  /** Null for the one that the window has */
  shape: orElse(z.nullable(z.enum(SHAPES)), null),
  motion: orElse(z.enum(MOTIONS), "kills"),
  hasTitle: orElse(z.boolean(), true),
  /** Who shot whom down, as it happens */
  hasKills: orElse(z.boolean(), true),
  hasAddress: orElse(z.boolean(), true),
  /** Over what is seen, in place of under it */
  isAtTop: orElse(z.boolean(), false),
  hasSound: orElse(z.boolean(), true),
});

export type ClipStyle = z.infer<typeof saved>;
export type ClipSwitch = "hasTitle" | "hasKills" | "hasAddress" | "hasSound";

const readSaved = (): ClipStyle => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

    return z.parse(saved, kept);
  } catch {
    // Spoilt, or a browser that keeps nothing
    return z.parse(saved, {});
  }
};

/** How the visitor likes clips: it is the same for the next one. */
export const useClipStyle = create<ClipStyle>()(readSaved);

export const chooseStyle = (chosen: Partial<ClipStyle>): void => {
  useClipStyle.setState(chosen);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useClipStyle.getState()));
  } catch {
    // Then only for as long as the page is open
  }
};
