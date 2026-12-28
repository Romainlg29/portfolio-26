import type { Team } from "./roster";

/** As the helmet marks them, and `--own`, `--friend` and `--threat` in the styles. */
export const TEAM_COLORS: Readonly<Record<Team, string>> = {
  own: "#9dffb0",
  friend: "#7cc8ff",
  foe: "#ff5230",
};
