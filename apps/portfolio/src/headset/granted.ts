import { windowFrames } from "./windowFrames";

declare global {
  interface Window {
    /** Asked for by the page's first script, before any code is here */
    grantedVr?: Promise<XRSession> | undefined;
  }
}

/**
 * Whoever goes on in VR waits in the dark for no longer than this: they then have the
 * page, which says how it goes and lets them put the headset on again.
 */
const LONGEST_MILLISECONDS = 45_000;

let isHeld = false;
let timer: ReturnType<typeof setTimeout> | undefined;

/** Gives the window its frames back, and knows of no session any more. */
const forget = (): void => {
  window.grantedVr = undefined;
  if (isHeld) windowFrames.release();
  isHeld = false;
  clearTimeout(timer);
};

const hold = (): void => {
  const { grantedVr } = window;

  if (!grantedVr || isHeld) return;

  // The headset stops them from now on, and all that loads waits by them
  isHeld = true;
  windowFrames.hold();
  timer = setTimeout(() => void dropGrant(), LONGEST_MILLISECONDS);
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
