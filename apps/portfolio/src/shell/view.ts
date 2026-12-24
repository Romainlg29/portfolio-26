export type View = "hangar" | "text";

let unmount: (() => void) | null = null;

/** The view an element names in `data-view`. */
export const viewOf = (element: Element): View =>
  element.getAttribute("data-view") === "hangar" ? "hangar" : "text";

/**
 * Shows the hangar or the text. The hangar's code is only fetched when it is
 * asked for, and a device that cannot draw it gets the text.
 */
export const showView = async (view: View): Promise<void> => {
  document.documentElement.dataset.view = view;

  if (view === "text") {
    unmount?.();
    unmount = null;

    return;
  }

  try {
    const { mountHangar } = await import("./mount");

    unmount ??= mountHangar(document.querySelector("#hangar")!);
  } catch (error) {
    console.warn("The hangar could not be drawn: showing the text.", error);
    await showView("text");
  }
};
