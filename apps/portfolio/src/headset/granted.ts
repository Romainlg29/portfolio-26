let isGranted = false;

/**
 * Hears whether the headset lets this page go on in VR, as the page before it
 * did: a browser says so once, as the page opens. Few do, and the others want
 * a press again.
 */
export const listenForGrant = (): void => {
  if (!("xr" in navigator)) return;

  navigator.xr!.addEventListener(
    "sessiongranted" as "devicechange",
    () => (isGranted = true),
    { once: true },
  );
};

/** Whether it does. It is good for one session. */
export const takeGrant = (): boolean => {
  const wasGranted = isGranted;

  isGranted = false;

  return wasGranted;
};
