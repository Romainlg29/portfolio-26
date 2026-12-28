import type { Battle, Drill, Refusal, Skill } from "../net/messages";

export const BATTLES: readonly { battle: Battle; name: string }[] = [
  { battle: "dogfight", name: "Dogfight" },
  { battle: "bvr", name: "BVR" },
];

export const ABOUT_BVR =
  "In BVR, beyond visual range, jets start 80 km apart with radar and long range missiles, and may fire from the start.";

export const SKILLS: readonly { skill: Skill; name: string }[] = [
  { skill: "rookie", name: "Rookie" },
  { skill: "veteran", name: "Veteran" },
  { skill: "ace", name: "Ace" },
];

export const DRILLS: readonly { drill: Drill; name: string }[] = [
  { drill: "free", name: "Free flight" },
  { drill: "drones", name: "Target drones" },
  { drill: "bandit", name: "Dodging bandit" },
];

export const REFUSALS: Readonly<Record<Refusal, string>> = {
  unclear: "This page is out of date. Reload it.",
  badLoadout: "What hangs on the jet does not fit. Change it in the hangar.",
  alreadyFighting: "You are in a fight already.",
  noSuchCode: "No one is waiting under that code.",
  tooMany: "Too many tries. Wait a minute.",
  takenOver: "You have come in from another page. Reload this one to fly here.",
  unavailable: "The server has trouble. Try again in a while.",
};

/** Nobody has come by then, and a bot is offered. */
export const LONG_WAIT_SECONDS = 20;
