import type { Panorama } from "./environment.worker";

type Answer = { url: string; panorama?: Panorama; error?: string };

let worker: Worker | null = null;

const startWorker = (): Worker =>
  (worker ??= new Worker(new URL("environment.worker.ts", import.meta.url), {
    type: "module",
  }));

const askWorker = (url: string, file: ArrayBuffer): Promise<Panorama> =>
  new Promise((resolve, reject) => {
    const reader = startWorker();
    const stop = new AbortController();
    const { signal } = stop;

    reader.addEventListener(
      "message",
      ({ data }: MessageEvent<Answer>) => {
        if (data.url !== url) return;

        stop.abort();
        if (data.panorama) resolve(data.panorama);
        else reject(new Error(data.error));
      },
      { signal },
    );
    reader.addEventListener(
      "error",
      () => {
        stop.abort();
        reject(new Error(`${url} could not be read`));
      },
      { signal },
    );
    reader.postMessage({ url, file }, [file]);
  });

/** Reads a panorama of light in a worker: tens of milliseconds of work. */
export const readPanorama = async (url: string): Promise<Panorama> => {
  // Fetched here, and not by the worker, which cannot use the page's preloads
  const fetching = fetch(url);

  startWorker();

  const response = await fetching;

  if (!response.ok) throw new Error(`${url}: ${response.status}`);

  return askWorker(url, await response.arrayBuffer());
};
