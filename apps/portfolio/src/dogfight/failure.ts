import { record } from "@/stats/record";
import { drawsByWebGL } from "./drawsByWebGL";
import { isMissingCode, reloadOutdated } from "@/shell/outdated";

const KEY = "dogfight-failed";
const LONGEST_REASON = 300;

/** What went wrong, and the first place it names: the page has no console. */
export const describeError = (error: unknown): string => {
  const [, place = ""] =
    /([\w-]+\.js:\d+:\d+)/.exec((error as Error | null)?.stack ?? "") ?? [];

  return `${String(error)} ${place}`.trim().slice(0, LONGEST_REASON);
};

const keep = (reason: string): void => {
  try {
    sessionStorage.setItem(KEY, reason);
  } catch {
    // Only the second reason is then known
  }
};

/** Why the page was opened again, once. Null when it was not. */
export const takeFirstReason = (): string | null => {
  try {
    const reason = sessionStorage.getItem(KEY);

    sessionStorage.removeItem(KEY);

    return reason;
  } catch {
    return null;
  }
};

/**
 * Opens the page again after a failure, if that can help: for the files of a
 * new version, or to draw through WebGL where WebGPU has failed.
 * @returns Whether it does
 */
export const openAgain = async (error: unknown): Promise<boolean> => {
  if (isMissingCode(error) && (await reloadOutdated())) return true;

  if (drawsByWebGL()) return false;

  const address = new URL(location.href);

  keep(describeError(error));
  address.searchParams.set("renderer", "webgl");
  location.replace(address);

  return true;
};

export const recordFailure = (reasons: readonly string[]): void =>
  record("dogfight-failed", { reason: reasons.join(" | ") });

/** Counts a first failure that the second try has made good, or may yet. */
export const recordRetry = (reason: string): void =>
  record("dogfight-retried", { reason });
