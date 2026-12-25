import { record } from "@/stats/record";
import { leaveBrokenHangar, viewOf } from "./view";

const KEY = "renderer";
const WEBGL = "webgl";

const isRemembered = (): boolean => {
  try {
    return sessionStorage.getItem(KEY) === WEBGL;
  } catch {
    return false;
  }
};

/** @returns Whether the browser keeps it: without that, a reload helps nobody */
const remember = (): boolean => {
  try {
    sessionStorage.setItem(KEY, WEBGL);

    return true;
  } catch {
    return false;
  }
};

/** Whether WebGL is to draw, by the address or since WebGPU failed. */
export const isWebGLAsked = (): boolean =>
  new URLSearchParams(location.search).get(KEY) === WEBGL || isRemembered();

let isLeaving = false;

/**
 * Gives up on a renderer that shows nothing, for nobody to be left before a
 * black page: from WebGPU to WebGL, for the rest of the visit, and from that
 * to the text. The page opens again, as all that is loaded is the old one's.
 */
export const leaveRenderer = (reason: string, isWebGL: boolean): void => {
  // One that is taken away on purpose is lost as well
  if (isLeaving || viewOf(document.documentElement) === "text") return;

  isLeaving = true;
  if (!isWebGL && remember()) {
    record("renderer-failed", { reason: reason.slice(0, 200) });
    location.reload();
  } else {
    void leaveBrokenHangar(new Error(reason)).finally(() => {
      isLeaving = false;
    });
  }
};
