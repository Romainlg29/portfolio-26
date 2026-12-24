/**
 * The words under a bar until they are pointed at, focused or tapped. They are
 * for the pleasure of it: never a name, a link, or what a sentence needs.
 */
export const redactions: readonly string[] = [
  "aircraft effects worked out from the physics",
  "the look comes out of them",
  "from the worst viewpoint",
  "built for coding agents",
  "does not freeze a frame",
  "a sixth-generation jet built by scripts",
  "draws only when something moves",
  "Decoy flares and chaff",
  "Hulls that float and make real wakes",
  "One setting, from clear to storm",
];

/** A piece of a text, and whether a bar is over it. */
export type Piece = { text: string; isRedacted: boolean };

/** Cuts a text at the words that go under a bar. */
export const redact = (text: string): Piece[] => {
  const words = redactions.find((candidate) => text.includes(candidate));

  if (words === undefined) return [{ text, isRedacted: false }];

  const start = text.indexOf(words);
  const pieces = [
    { text: text.slice(0, start), isRedacted: false },
    { text: words, isRedacted: true },
    ...redact(text.slice(start + words.length)),
  ];

  return pieces.filter((piece) => piece.text !== "");
};
