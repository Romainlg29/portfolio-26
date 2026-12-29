import * as z from "zod/mini";
import { askAccount } from "./accountServer";
import { openQrSheet } from "./qrSheet";
import { surely } from "./surely";
import { attempt, refresh } from "./useAccount";
import { wait } from "./wait";

/** The server lets each visitor ask no more than every 2 s in the long run. */
const ASK_AGAIN_MILLISECONDS = 3000;
const WORDS =
  "On the headset, on the same Wi-Fi: Account, Scan a QR code. Then look at this. It is good for two minutes.";

const offer = z.object({ code: z.string() });
const standing = z.object({ takenBy: z.nullable(z.string()) });

/**
 * Shows a QR code by which a headset signs in, once a passkey was shown. Whoever
 * reads it is in, so it is withdrawn as soon as it is out of sight.
 */
export const showOffer = (): void =>
  void attempt(async () => {
    const { code } = z.parse(
      offer,
      await surely(() => askAccount("/offer/make")),
    );
    const sheet = openQrSheet(code, WORDS);
    const shut = sheet.closed.then(() => true);

    try {
      while (!(await Promise.race([shut, wait(ASK_AGAIN_MILLISECONDS)]))) {
        const { takenBy } = z.parse(
          standing,
          await askAccount("/offer/standing"),
        );

        if (takenBy !== null) {
          await refresh();

          return `${takenBy} is signed in as you. If it is not yours, sign out all browsers.`;
        }
      }
      await askAccount("/offer/withdraw");

      return null;
    } finally {
      sheet.close();
    }
  });
