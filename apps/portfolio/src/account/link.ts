import * as z from "zod/mini";
import { askAccount, Refused } from "./accountServer";
import { nameOfDevice } from "./askPasskey";
import { surely } from "./surely";
import { attempt, refresh, useAccount } from "./useAccount";

/** The server lets each visitor ask no more than every 2 s in the long run. */
const ASK_AGAIN_MILLISECONDS = 4000;

const asked = z.object({ ticket: z.string(), code: z.string() });
const standing = z.object({ username: z.nullable(z.string()) });
const guest = z.object({ name: z.string() });

const wait = (milliseconds: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

/** Whether somebody has typed the code by now. The net may be away for a moment. */
const isLetIn = async (ticket: string): Promise<boolean> => {
  try {
    const answer = await askAccount("/link/finish", { ticket });

    return z.parse(standing, answer).username !== null;
  } catch (error) {
    if (error instanceof Refused && error.reason === "unreachable") {
      return false;
    }

    throw error;
  }
};

/** Shows a code, and signs in once its owner has typed it somewhere else. */
export const showCode = (): void =>
  void attempt(async () => {
    const { ticket, code } = z.parse(
      asked,
      await askAccount("/link/begin", { name: nameOfDevice() }),
    );

    useAccount.setState({ link: code });
    try {
      do {
        await wait(ASK_AGAIN_MILLISECONDS);
        if (useAccount.getState().link !== code) return null;
      } while (!(await isLetIn(ticket)));
    } finally {
      useAccount.setState({ link: null });
    }
    await refresh();

    return null;
  });

/** Nobody waits for it to be typed any more. */
export const hideCode = (): void => useAccount.setState({ link: null });

/** Asks which device it is that shows a code. */
export const lookAtCode = (code: string): void =>
  void attempt(async () => {
    const { name } = z.parse(guest, await askAccount("/link/look", { code }));

    useAccount.setState({ guest: { code, name } });

    return null;
  });

export const turnAway = (): void => useAccount.setState({ guest: null });

export const letIn = (): void =>
  void attempt(async () => {
    const code = useAccount.getState().guest?.code;

    if (code === undefined) return null;

    await surely(() => askAccount("/link/approve", { code }));
    turnAway();

    return "It is let in, and signs in within a few seconds.";
  });
