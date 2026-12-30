import { createHash } from "node:crypto";
import { globSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

export const repository = fileURLToPath(new URL("../../../", import.meta.url));

const SOURCES = [
  "Cargo.lock",
  "Cargo.toml",
  "crates/{combat,page}/Cargo.toml",
  "crates/combat/build.rs",
  "crates/{combat,page}/src/**/*.rs",
  "crates/combat/flight/*.flight",
  "crates/combat/ground/*.{bin,json}",
  "crates/combat/rcs/*.rcs",
];

/** Changes with the rules, for a test to tell when `rules.wasm` is outdated. */
export const fingerprintRules = (): string => {
  const hash = createHash("sha256");

  for (const path of globSync(SOURCES, { cwd: repository }).toSorted()) {
    hash.update(path).update(readFileSync(join(repository, path)));
  }

  return hash.digest("hex").slice(0, 16);
};
