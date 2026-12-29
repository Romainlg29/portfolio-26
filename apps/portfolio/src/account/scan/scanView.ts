let view: HTMLVideoElement | null = null;

/** What the camera sees while a code is looked for, for the jet's screen. */
export const scanView = (): HTMLVideoElement | null => view;

export const setScanView = (video: HTMLVideoElement | null): void => {
  view = video;
};
