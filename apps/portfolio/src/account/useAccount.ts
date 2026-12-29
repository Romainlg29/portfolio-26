import { create } from "zustand";
import { fetchOverview, type Overview, Refused } from "./accountServer";
import { describeReason } from "./reasons";

type AccountState = {
  /** Null until the server has said */
  status: "none" | "unreachable" | "signedOut" | "signedIn" | null;
  overview: Overview | null;
  /** Told once, and shown until the owner has kept them */
  codes: readonly string[] | null;
  /** What this browser shows, to be typed where the owner is signed in */
  link: string | null;
  /** Whether a QR code is looked for with the camera, and whether that is allowed yet */
  scan: "asking" | "looking" | null;
  /** Another browser that shows one, and is not let in yet */
  guest: { code: string; name: string } | null;
  isBusy: boolean;
  /** How the last deed went */
  word: { text: string; isTrouble: boolean } | null;
};

export const useAccount = create<AccountState>()(() => ({
  status: null,
  overview: null,
  codes: null,
  link: null,
  scan: null,
  guest: null,
  isBusy: false,
  word: null,
}));

const statusOf = (reason: string): AccountState["status"] => {
  if (reason === "noAccounts") return "none";

  return reason === "signedOut" ? "signedOut" : "unreachable";
};

/** Asks who is signed in, and what there is of them. */
export const refresh = async (): Promise<void> => {
  try {
    useAccount.setState({
      overview: await fetchOverview(),
      status: "signedIn",
    });
  } catch (error) {
    const reason = error instanceof Refused ? error.reason : "unavailable";

    useAccount.setState({ overview: null, status: statusOf(reason) });
  }
};

/**
 * Does one thing, with every key at rest until it is done, and says how it went.
 * @param act What to do. It returns what there is to say
 */
export const attempt = async (
  act: () => Promise<string | null>,
): Promise<void> => {
  if (useAccount.getState().isBusy) return;

  useAccount.setState({ isBusy: true, word: null });
  try {
    const text = await act();

    useAccount.setState({
      word: text === null ? null : { text, isTrouble: false },
    });
  } catch (error) {
    const reason = error instanceof Refused ? error.reason : "";

    // It may have ended meanwhile, in another window or by itself
    if (reason === "signedOut") await refresh();
    useAccount.setState({
      word: { text: describeReason(reason), isTrouble: true },
    });
  } finally {
    useAccount.setState({ isBusy: false });
  }
};
