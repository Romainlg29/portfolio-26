import { onProgress, reportFirstPicture } from "@/loading";

/** Files asked for later would send the light back along the jet. */
let shownShare = 0;

/** Lights the jet, and fills the bar, this far. */
export const showShare = (share: number): void => {
  if (share <= shownShare) return;

  const bar = document.querySelector<HTMLProgressElement>("#loading-progress");

  shownShare = share;
  document
    .querySelector<HTMLElement>("#loading")
    ?.style.setProperty("--share", share.toFixed(3));
  if (bar) bar.value = share;
};

type Loading = {
  /** What is said once all files are here, and the picture is made of them */
  lastWords: string;
  /** How far it is as the first file is asked for */
  from?: number;
};

/** Shows how much of the files is here, on the page's own loading screen. */
export const reportLoading = ({
  lastWords,
  from = 0,
}: Loading): (() => void) => {
  const stage = document.querySelector("#loading-stage");

  return onProgress(({ share, isComplete }) => {
    showShare(from + share * (1 - from));
    // Read out as it changes: once, and not at every per cent
    if (stage && isComplete) stage.textContent = lastWords;
  });
};

/** Lifts the loading screen. Only the desk is seen from where its jet is drawn. */
export const liftLoading = (): void => {
  document.documentElement.dataset.ready =
    location.pathname === "/" ? "" : "elsewhere";
};

export const showHangar = (): void => {
  liftLoading();
  reportFirstPicture();
};
