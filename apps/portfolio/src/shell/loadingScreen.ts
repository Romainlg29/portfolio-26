import { onProgress, reportFirstPicture } from "@/loading";

/** Shows how much of the hangar is here, on the page's own loading screen. */
export const reportLoading = (): (() => void) => {
  const bar = document.querySelector<HTMLProgressElement>("#loading-progress");
  const stage = document.querySelector("#loading-stage");

  return onProgress(({ share, isComplete }) => {
    if (bar) bar.value = share;
    if (stage) {
      stage.textContent = isComplete
        ? "Turning the lights on"
        : `Loading the hangar, ${Math.round(share * 100)} %`;
    }
  });
};

/** Lifts the loading screen off the hangar. */
export const showHangar = (): void => {
  document.documentElement.dataset.ready = "";
  reportFirstPicture();
};
