/** A file being fetched, and how much of it is here. */
type Transfer = { bytes: number; loadedBytes: number };

type ProgressSnapshot = {
  /** 0 to 1 of the bytes of everything asked for */
  share: number;
  isComplete: boolean;
};

const transfers = new Map<string, Transfer>();
const listeners = new Set<(progress: ProgressSnapshot) => void>();

/** How far the files asked for have come, by their bytes. */
export const measureProgress = (
  files: Iterable<Transfer>,
): ProgressSnapshot => {
  let bytes = 0;
  let loadedBytes = 0;

  for (const file of files) {
    bytes += file.bytes;
    loadedBytes += Math.min(file.loadedBytes, file.bytes);
  }

  return {
    share: bytes === 0 ? 0 : loadedBytes / bytes,
    isComplete: bytes > 0 && loadedBytes === bytes,
  };
};

/** Records how much of a file is here. */
export const reportTransfer = (
  url: string,
  loadedBytes: number,
  bytes: number,
): void => {
  transfers.set(url, { bytes, loadedBytes });

  const progress = measureProgress(transfers.values());

  for (const listener of listeners) listener(progress);
};

/** Calls back each time more of any file is here. */
export const onProgress = (
  listener: (progress: ProgressSnapshot) => void,
): (() => void) => {
  listeners.add(listener);

  return () => void listeners.delete(listener);
};

let show = (): void => undefined;

/** The first picture on screen: what can wait for it is fetched after. */
export const firstPicture = new Promise<void>((resolve) => {
  show = resolve;
});

/** Says the first picture is on screen. */
export const reportFirstPicture = (): void => {
  performance.mark("hangar-ready");
  show();
};
