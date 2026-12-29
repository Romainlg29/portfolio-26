import * as z from "zod/mini";
import { PARTS, type Settings } from "../net/settingsServer";

const STORAGE_KEY = "account-settings";

const agreed = z.object({
  pilot: z.number(),
  parts: z.partialRecord(z.enum(PARTS), z.string()),
});

/**
 * What this browser and the account had both, when they last met. What is
 * otherwise in the browser by now was changed in it since.
 * @param pilot Whose account it is: that of somebody else says nothing
 */
export const readAgreed = (pilot: number): Settings => {
  try {
    const kept: unknown = JSON.parse(
      localStorage.getItem(STORAGE_KEY) ?? "null",
    );
    const { data } = z.safeParse(agreed, kept);

    if (data?.pilot !== pilot) return new Map();

    return new Map(
      PARTS.flatMap((part) => {
        const text = data.parts[part];

        return text === undefined ? [] : [[part, text]];
      }),
    );
  } catch {
    // Spoilt, or a browser that keeps nothing
    return new Map();
  }
};

export const keepAgreed = (pilot: number, parts: Settings): void => {
  try {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ pilot, parts: Object.fromEntries(parts) }),
    );
  } catch {
    // Then the account's count at the next visit
  }
};

export const dropAgreed = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nor were there any
  }
};
