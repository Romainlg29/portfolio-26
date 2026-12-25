import { record } from "@/stats/record";
import { isMissingCode, reloadOutdated } from "./outdated";
import { showTextOf } from "./pageText";

export type View = "hangar" | "text";

let unmount: (() => void) | null = null;

/** The view an element names in `data-view`. */
export const viewOf = (element: Element): View =>
  element.getAttribute("data-view") === "hangar" ? "hangar" : "text";

/** Keeps the view for the next page of this visit, if the browser lets it. */
const remember = (view: View): void => {
  try {
    sessionStorage.setItem("view", view);
  } catch {
    // Each page then chooses for itself
  }
};

const showText = async (): Promise<void> => {
  unmount?.();
  unmount = null;
  if (!(await showTextOf(location.pathname))) location.reload();
};

/**
 * Leaves a hangar that broke for the text, which cannot. If only its code was
 * replaced by a new version, the page opens again, or the next one tries again.
 */
export const leaveBrokenHangar = async (error: unknown): Promise<void> => {
  console.warn("The hangar broke: showing the text.", error);
  record("hangar-failed", { reason: String(error).slice(0, 200) });

  if (!isMissingCode(error)) {
    await showView("text");
  } else if (!(await reloadOutdated())) {
    document.documentElement.dataset.view = "text";
    await showText();
  }
};

/**
 * Shows the hangar or the text. The hangar's code is only fetched when it is
 * asked for, and a device that cannot draw it gets the text.
 */
export const showView = async (view: View): Promise<void> => {
  document.documentElement.dataset.view = view;
  remember(view);
  record("view", { view });

  if (view === "text") {
    await showText();

    return;
  }

  performance.mark("hangar-asked");
  try {
    const { mountHangar } = await import("./mount");

    unmount ??= mountHangar(document.querySelector("#hangar")!);
  } catch (error) {
    await leaveBrokenHangar(error);
  }
};
