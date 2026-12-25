/** What Safari, Chrome and Firefox, then Vite, say of code that is gone. */
const MISSING_CODE =
  /module script failed|dynamically imported module|unable to preload/i;
/** Longer than a reload, so that one that does not help is not repeated. */
const APART_MILLISECONDS = 60_000;

/**
 * Whether the code of the page could not be fetched: the site was updated
 * during the visit, and the files of the version it began with are gone.
 */
export const isMissingCode = (error: unknown): boolean =>
  MISSING_CODE.test(String(error));

const mayReload = (): boolean => {
  try {
    const last = Number(sessionStorage.getItem("reloaded"));

    if (Date.now() - last < APART_MILLISECONDS) return false;

    sessionStorage.setItem("reloaded", String(Date.now()));

    return true;
  } catch {
    // Nothing would stop it from reloading for ever
    return false;
  }
};

/**
 * Opens the page again for its new version.
 * @returns Whether it does: not twice in a row, nor while the site is away
 */
export const reloadOutdated = async (): Promise<boolean> => {
  try {
    const { ok } = await fetch(location.href, { cache: "no-store" });

    if (!ok || !mayReload()) return false;
  } catch {
    return false;
  }
  location.reload();

  return true;
};
