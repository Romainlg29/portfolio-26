/**
 * Whether the page is seen in a Meta Quest's own browser. A phone too says that
 * it can show a page in VR, in a holder of cardboard, so nothing else is asked.
 */
export const isHeadset = (): boolean =>
  "xr" in navigator && navigator.userAgent.includes("OculusBrowser");
