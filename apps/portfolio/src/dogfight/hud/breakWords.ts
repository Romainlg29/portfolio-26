import type { Scope } from "./Scope";

/** Letters of the instructions, of the picture's width. */
const WORDS_SHARE = 0.9;
const LETTER_WIDTH = 0.62;

/** How many letters of a size a line has room for. */
export const lettersAcross = (
  { width, scale, itemSize }: Scope,
  size: number,
): number =>
  Math.floor((width * WORDS_SHARE) / (size * scale * itemSize * LETTER_WIDTH));

/** Breaks a sentence into lines that a phone has room for. */
export const breakWords = (
  words: string,
  letters: number,
): readonly string[] => {
  const lines: string[] = [];

  for (const word of words.split(" ")) {
    const line = lines.at(-1);

    if (line === undefined || line.length + word.length + 1 > letters) {
      lines.push(word);
    } else lines[lines.length - 1] = `${line} ${word}`;
  }

  return lines;
};
