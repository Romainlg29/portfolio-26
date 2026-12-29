import { dropGrant } from "@/headset/granted";
import { record } from "@/stats/record";
import { isMissingCode, reloadOutdated } from "./outdated";
import { showTextOf } from "./pageText";
import { mayRetry } from "./retry";
import { tellWhy } from "./tellWhy";

export type View = "hangar" | "text";

let unmount: (() => void) | null = null;

/** The view an element names in `data-view`. */
export const viewOf = (element: Element): View =>
  element.getAttribute("data-view") === "hangar" ? "hangar" : "text";

/** Read by the page's own script, before anything is shown. */
const KEY = "chosen-view";

/**
 * Keeps the view for the page that a link of this one opens, if the browser
 * lets it. One that is reloaded, or come to from elsewhere, is the hangar.
 */
const remember = (view: View): void => {
  try {
    sessionStorage.setItem(KEY, view);
  } catch {
    // Each page then has the hangar
  }
};

/** The page is whole without it: its glass is then still, and its links are links. */
const wakeGlass = async (): Promise<void> => {
  try {
    (await import("@/document/liveGlass")).wakeGlass();
  } catch (error) {
    console.warn("The glass stays still.", error);
  }
};

const showText = async (): Promise<void> => {
  unmount?.();
  unmount = null;
  if (await showTextOf(location.pathname)) void wakeGlass();
  else location.reload();
};

/**
 * Leaves a hangar that broke: it opens again once, and then gives way to the
 * text, which cannot break. If only its code was replaced by a new version, the
 * page opens again too, or the next one tries again.
 */
export const leaveBrokenHangar = async (error: unknown): Promise<void> => {
  console.warn("The hangar broke.", error);
  record("hangar-failed", { reason: String(error).slice(0, 200) });

  if (!isMissingCode(error)) {
    if (mayRetry()) location.reload();
    else {
      await showView("text");
      tellWhy(error);
    }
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
    void dropGrant();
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
