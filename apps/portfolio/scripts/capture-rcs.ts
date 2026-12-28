/**
 * Measures how large the jet is to a radar, for the dogfight: `pnpm --filter
 * portfolio rcs`. It writes `crates/combat/rcs/jet.rcs`, whose README tells when
 * to run it. It needs Rust, and a graphics card for some hours.
 *
 * What it is given goes to the tool too, such as `--side 33 --views 1` for half
 * the resolution in minutes.
 */
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runnerImport } from "vite";
import { repository } from "./rules-fingerprint.ts";
import { writeWingLoads } from "./wing-loads.ts";

type Hardpoints = typeof import("../src/jet/hardpoints");
type Assignment = import("../src/jet/hardpoints").Assignment;
type Attachment = { to: string; model: string; node: string };

const site = join(repository, "apps/portfolio");
const models = join(site, "public/models");
const folder = join(repository, "target/rcs");
const LOADS_FILE = join(folder, "wing-loads.glb");

const { module: jet } = await runnerImport<Hardpoints>(
  join(site, "src/jet/hardpoints/index.ts"),
);

mkdirSync(folder, { recursive: true });

const { loadNames, storeNames, bare } = await writeWingLoads(
  join(models, "stores.glb"),
  LOADS_FILE,
);

const attach = (id: string, node: string, model: string): Attachment => ({
  to: jet.hardpoints.find((hardpoint) => hardpoint.id === id)!.node,
  model,
  node,
});

/** What a loadout has at a place, for the tool to hang there. */
const attachmentsOf = (assignment: Assignment, place: "bay" | "wing") =>
  jet
    .carriedBy(assignment, place)
    .map(({ id, load }) =>
      place === "wing"
        ? attach(id, loadNames.get(load.id)!, LOADS_FILE)
        : attach(id, storeNames.get(load.kind)!, join(models, "stores.glb")),
    );

const presetNamed = (name: string): Assignment =>
  jet.presets.find(({ id }) => id === name)!.assignment;

const ONE_ON_EACH_PYLON: Assignment = {
  "left-wing-1": "aam_long_range",
  "left-wing-2": "aam_short_range",
  "right-wing-1": "aam_long_range",
  "right-wing-2": "aam_short_range",
};

// `rcs.rs` reads these by name, and tells how they add up
const states = [
  { name: "clean" },
  {
    name: "pylons",
    attach: jet.pylonsOf({}, true).map((id) => attach(id, bare, LOADS_FILE)),
  },
  { name: "singles", attach: attachmentsOf(ONE_ON_EACH_PYLON, "wing") },
  { name: "racks", attach: attachmentsOf(presetNamed("missiles"), "wing") },
  { name: "heavy", attach: attachmentsOf(presetNamed("heavy"), "wing") },
  {
    name: "bay open",
    play: { ANIM_Bay_Open: 1 },
    attach: attachmentsOf(presetNamed("air"), "bay"),
  },
];
const statesFile = join(folder, "states.json");

writeFileSync(statesFile, `${JSON.stringify(states, null, 2)}\n`);

/** The tool of the same commit as the reader that the game is built with. */
const [, address, commit] = readFileSync(
  join(repository, "Cargo.lock"),
  "utf8",
).match(/git\+(https:[^?#"]*\/aeronautic)[^#"]*#([0-9a-f]+)/)!;

const run = (command: string, options: readonly string[]) =>
  execFileSync(command, options, { cwd: repository, stdio: "inherit" });

run("cargo", [
  ...["install", "--git", address!, "--rev", commit!, "--locked"],
  ...["--root", folder, "aeronautic-radar-capture"],
]);
run(join(folder, "bin/radar-capture"), [
  join(models, "jet-0.glb"),
  ...["--output", join(repository, "crates/combat/rcs/jet.rcs")],
  ...["--band", "X", "--play", "ANIM_Gear_Retract=1"],
  ...["--absorb", "Airframe_RAM*=10", "--states", statesFile],
  ...process.argv.slice(2),
]);
