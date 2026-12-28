import type { BoardEntry } from "@/deck/board";
import { callsignOf } from "../../combat/useDogfight";
import {
  describeGroupEnding,
  describeStanding,
  TITLES,
  WATCHED_TITLE,
} from "../../menu/endings";
import {
  type Ended,
  type Side,
  SIDES,
  type Standing,
} from "../../net/messages";
import type { LiveKey, LivePage } from "../liveBoard";

/** The teams in the order of their jets, or none where each flew for itself. */
const teamsOf = (standings: readonly Standing[]): readonly Side[] => {
  const teams = [...new Set(standings.map(({ team }) => team))];

  return teams.length < standings.length
    ? teams.toSorted((one, two) => SIDES.indexOf(one) - SIDES.indexOf(two))
    : [];
};

type TeamStanding = { flying: number; damageTaken: number; kills: number };

const standingOfTeams = (
  standings: readonly Standing[],
): ReadonlyMap<Side, TeamStanding> => {
  const teams = new Map<Side, TeamStanding>();

  for (const { team, fallen, damageTaken, kills } of standings) {
    const sum = teams.get(team) ?? { flying: 0, damageTaken: 0, kills: 0 };

    sum.flying += fallen === null ? 1 : 0;
    sum.damageTaken += damageTaken;
    sum.kills += kills;
    teams.set(team, sum);
  }

  return teams;
};

/** The best team first, as the rules have it, and in each team whoever still flies. */
const inOrder = (standings: readonly Standing[]): readonly Standing[] => {
  const teams = standingOfTeams(standings);

  return standings.toSorted((one, two) => {
    const [first, second] = [teams.get(one.team)!, teams.get(two.team)!];

    return (
      second.flying - first.flying ||
      first.damageTaken - second.damageTaken ||
      second.kills - first.kills ||
      SIDES.indexOf(one.team) - SIDES.indexOf(two.team) ||
      Number(one.fallen !== null) - Number(two.fallen !== null) ||
      two.kills - one.kills
    );
  });
};

/** For one who only watched. The best side has more in the air, or less damage. */
const describeWinner = (
  standings: readonly Standing[],
  teams: readonly Side[],
): string => {
  const [best, next] = [...standingOfTeams(standings)].map(([side, sum]) => ({
    side,
    ...sum,
  }));

  if (!best || best.flying === 0) return "Nobody is left in the air.";
  if (next?.flying === best.flying && next.damageTaken === best.damageTaken) {
    return "Time is up, and nobody is ahead.";
  }

  const team = teams.indexOf(best.side);
  const name =
    team < 0 ? callsignOf(SIDES.indexOf(best.side)) : `Team ${team + 1}`;

  return `${name ?? "The last jet"} has won.`;
};

/**
 * After a fight among many: how each has done, the best first.
 * @param own The visitor's jet, or null for one who only watched
 */
export const readStandings = (
  result: Ended,
  own: Side | null,
  keys: readonly LiveKey[],
): LivePage => {
  const standings = inOrder(result.standings ?? []);
  const teams = teamsOf(standings);
  const entryOf = (standing: Standing, index: number): BoardEntry => {
    const callsign = callsignOf(SIDES.indexOf(standing.side)) ?? "Jet";
    const team = teams.indexOf(standing.team);

    return {
      name: `${index + 1}  ${callsign}${team < 0 ? "" : `, team ${team + 1}`}`,
      value: describeStanding(standing),
      isOwn: standing.side === own,
    };
  };

  return {
    title: own === null ? WATCHED_TITLE : TITLES[result.score],
    lines: [
      own === null
        ? describeWinner(standings, teams)
        : describeGroupEnding(result, own),
    ],
    entries: standings.map((standing, index) => entryOf(standing, index)),
    groups: [{ columns: keys.length, keys }],
  };
};
