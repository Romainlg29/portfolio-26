/** The display's colours: a HUD's green, and the site's one red for harm. */
const inks = {
  green: "#9dffb0",
  dim: "rgba(157, 255, 176, 0.75)",
  bright: "#ffffff",
  threat: "#ff5230",
  /** Of one's own team, and of nothing else */
  friend: "#7cc8ff",
} satisfies Record<string, string>;

export type Ink = keyof typeof inks;

/** Under the rest, as three quarters of its light come through. */
const DIM = "bf";

/** What all of it is written in from now on. Harm and friends keep their colours. */
let visor = { green: inks.green, dim: inks.dim };

export const wearVisor = (color: string): void => {
  visor = { green: color, dim: `${color}${DIM}` };
};

export const colorOf = (ink: Ink): string =>
  ink === "green" || ink === "dim" ? visor[ink] : inks[ink];
