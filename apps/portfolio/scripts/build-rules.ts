/**
 * Compiles `crates/page` for the dogfight's page. It needs Rust and its target:
 * `rustup target add wasm32-unknown-unknown`. What it makes is committed, so
 * that nobody else needs them.
 */
import { execFileSync } from "node:child_process";
import { copyFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fingerprintRules, repository } from "./rules-fingerprint.ts";

const TARGET = "wasm32-unknown-unknown";
const PROFILE = "small";

execFileSync(
  "cargo",
  ["build", "--package", "page", "--lib", "--locked"].concat(
    ["--profile", PROFILE],
    ["--target", TARGET],
  ),
  { cwd: repository, stdio: "inherit" },
);

const folder = join(repository, "apps/portfolio/src/dogfight/flight");

copyFileSync(
  join(repository, "target", TARGET, PROFILE, "page.wasm"),
  join(folder, "rules.wasm"),
);
// What the trained bot flies by, which the page hands to the rules
for (const model of ["pilot.bin", "guns.bin"]) {
  copyFileSync(
    join(repository, "crates/combat/models", model),
    join(folder, model),
  );
}
writeFileSync(join(folder, "rules.fingerprint"), `${fingerprintRules()}\n`);
