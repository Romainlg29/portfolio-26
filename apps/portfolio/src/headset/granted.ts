import { keepWindowFrames } from "@/dogfight/vr/keepWindowFrames";

declare global {
  interface Window {
    /** Asked for by the page's first script, before any code is here */
    grantedVr?: Promise<XRSession> | undefined;
  }
}

let restoreFrames: (() => void) | null = null;

/** Gives the window its frames back, and knows of no session any more. */
const forget = (): void => {
  window.grantedVr = undefined;
  restoreFrames?.();
  restoreFrames = null;
};

const hold = (): void => {
  const { grantedVr } = window;

  if (!grantedVr || restoreFrames) return;

  // The headset stops them from now on, and all that loads waits by them
  restoreFrames = keepWindowFrames();
  grantedVr.then(
    (session) => session.addEventListener("end", forget, { once: true }),
    forget,
  );
};

/**
 * Keeps the session that a headset lets this page go on in, as the page before
 * it was in one. It says so as the page opens, and takes the answer only then:
 * the first script in the page asks, and the picture comes seconds later.
 */
export const listenForGrant = (): void => {
  if (!("xr" in navigator)) return;

  hold();
  navigator.xr!.addEventListener("sessiongranted" as "devicechange", hold);
};

/** The session to go on in, once, or null where there is none. */
export const takeGrant = async (): Promise<XRSession | null> => {
  try {
    const session = await window.grantedVr;

    // It may have been taken off meanwhile
    if (!session || !window.grantedVr) return null;

    session.removeEventListener("end", forget);
    forget();

    return session;
  } catch {
    return null;
  }
};

/** Leaves VR where nothing will be shown in it. */
export const dropGrant = async (): Promise<void> => {
  const session = await takeGrant();

  await session?.end();
};
