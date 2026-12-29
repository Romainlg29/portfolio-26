import { Refused } from "./accountServer";
import { showPasskey } from "./askPasskey";

/** What could take an account away needs a passkey, unless one was just shown. */
export const surely = async <Answer>(
  ask: () => Promise<Answer>,
): Promise<Answer> => {
  try {
    return await ask();
  } catch (error) {
    if (!(error instanceof Refused) || error.reason !== "unconfirmed") {
      throw error;
    }
  }

  await showPasskey("/confirm");

  return ask();
};
