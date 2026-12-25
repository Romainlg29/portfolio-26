import { onProgress, reportFirstPicture } from "@/loading";

/** Files asked for later would send the light back along the jet. */
let shownShare = 0;

/** Shows how much of the hangar is here, on the page's own loading screen. */
export const reportLoading = (): (() => void) => {
  const screen = document.querySelector<HTMLElement>("#loading");
  const bar = document.querySelector<HTMLProgressElement>("#loading-progress");
  const figure = document.querySelector("#loading-share");
  const stage = document.querySelector("#loading-stage");

  return onProgress(({ share, isComplete }) => {
    if (share <= shownShare) return;

    shownShare = share;
    screen?.style.setProperty("--share", share.toFixed(3));
    if (bar) bar.value = share;
    if (figure) figure.textContent = `${Math.floor(share * 100)} %`;
    // Read out as it changes: once, and not at every per cent
    if (stage && isComplete) stage.textContent = "Lights coming on";
  });
};

/** Lifts the loading screen off the hangar. */
export const showHangar = (): void => {
  document.documentElement.dataset.ready =
    location.pathname === "/" ? "" : "elsewhere";
  reportFirstPicture();
};
