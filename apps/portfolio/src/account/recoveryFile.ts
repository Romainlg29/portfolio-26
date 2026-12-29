import { keepFile } from "./keepFile";
import { useAccount } from "./useAccount";

const write = (codes: readonly string[]): string =>
  `Recovery codes for ${location.host}, each good for once:\n\n${codes.join("\n")}\n`;

const say = (text: string, isTrouble = false): void =>
  useAccount.setState({ word: { text, isTrouble } });

export const saveCodes = (codes: readonly string[]): void => {
  keepFile("recovery-codes.txt", write(codes));
  say("They are in recovery-codes.txt.");
};

export const copyCodes = async (codes: readonly string[]): Promise<void> => {
  try {
    await navigator.clipboard.writeText(write(codes));
    say("Copied.");
  } catch {
    say("They could not be copied. Save them, or write one down.", true);
  }
};
