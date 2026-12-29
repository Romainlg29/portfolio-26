/** Why something was not done, for the visitor. */
const WORDS: ReadonlyMap<string, string> = new Map([
  ["noAccounts", "There are no accounts here yet."],
  ["unreachable", "The server does not answer. Try again in a while."],
  ["unavailable", "The server is in trouble. Try again in a while."],
  ["tooMany", "Too many tries. Wait a few minutes."],
  ["notWelcome", "The server does not take that from this page."],
  ["signedOut", "You are signed out. Sign in again."],
  ["signedIn", "You are signed in already. Open the page again."],
  [
    "badUsername",
    "Take 3 to 20 letters, digits, - or _, and nothing rude or official.",
  ],
  ["usernameTaken", "Somebody has that username, or one that looks like it."],
  ["hasAccount", "This browser's pilot has an account already. Sign in."],
  ["fighting", "You are in a fight. End it first."],
  ["expired", "That took too long. Try again."],
  ["badPasskey", "That passkey opens no account here."],
  ["badCode", "That code is wrong, too old or used already."],
  [
    "anotherNetwork",
    "The two devices have to be on the same Wi-Fi. A VPN or iCloud Private Relay gets in the way.",
  ],
  [
    "noCamera",
    "The headset gives no camera. A Quest 3 or 3S has one: allow Headset cameras by the lock beside the address, or show a code.",
  ],
  [
    "cameraBlocked",
    "The camera is not allowed. Allow Headset cameras by the lock beside the address, or show a code.",
  ],
  ["cameraBusy", "Something else uses the camera. Close it, or show a code."],
  ["mostPasskeys", "You have ten passkeys, and that is all there can be."],
  ["lastPasskey", "It is your only passkey. Add another one first."],
  ["full", "There is no room for another account."],
  ["gone", "It is not there any more."],
  ["notShown", "No passkey was used, so nothing has changed."],
  ["noPasskeys", "This browser knows no passkeys. Do that in another one."],
  ["alreadyThere", "This device has a passkey for your account already."],
]);

export const describeReason = (reason: string): string =>
  WORDS.get(reason) ?? "That did not work. Try again in a while.";
