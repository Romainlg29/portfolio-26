import * as z from "zod/mini";
import { create } from "zustand";
import { SHAPES } from "./clipPicture";
import { COLORS, ENTRANCES, FACES, type TextLook } from "./clipTexts";

const STORAGE_KEY = "dogfight-clip-style";

// Named so, as it is no promise's
const { catch: orElse } = z;

const saved = z.object({
  /** Null for the one that the window has */
  shape: orElse(z.nullable(z.enum(SHAPES)), null),
  /** Null for what the device can do */
  isFine: orElse(z.nullable(z.boolean()), null),
  hasTitle: orElse(z.boolean(), true),
  /** Who shot whom down, as it happens */
  hasKills: orElse(z.boolean(), true),
  hasAddress: orElse(z.boolean(), true),
  hasSound: orElse(z.boolean(), true),
  face: orElse(z.enum(FACES), "clean"),
  color: orElse(z.enum(COLORS), "#ffffff"),
  entrance: orElse(z.enum(ENTRANCES), "rise"),
});

export type ClipStyle = z.infer<typeof saved>;

const readSaved = (): ClipStyle => {
  try {
    const kept: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}");

    return z.parse(saved, kept);
  } catch {
    // Spoilt, or a browser that keeps nothing
    return z.parse(saved, {});
  }
};

/** How the visitor likes clips: the next one begins so. */
export const useClipStyle = create<ClipStyle>()(readSaved);

export const chooseStyle = (chosen: Partial<ClipStyle>): void => {
  useClipStyle.setState(chosen);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(useClipStyle.getState()));
  } catch {
    // Then only for as long as the page is open
  }
};

/** How words are written at first: under what there is to see. */
export const likedLook = (): TextLook => {
  const { face, color, entrance } = useClipStyle.getState();

  return { face, color, entrance, size: 1, x: 0.5, y: 0.8 };
};
