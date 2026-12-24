// node check/index.js [--models <dir>] [--level 0..4]… [--stores] [--only <check>]… [--all]

import { parseArgs } from "node:util";
import { MODELS } from "../pipeline/paths.js";
import { runChecks } from "./run.js";

const SHOWN_PROBLEMS = 20;

const { values } = parseArgs({
  options: {
    models: { type: "string", default: MODELS },
    level: { type: "string", multiple: true },
    stores: { type: "boolean", default: false },
    only: { type: "string", multiple: true },
    all: { type: "boolean", default: false },
  },
});

const COLUMNS = [
  "budgets", "geometry", "facing", "bounds", "looks", "controls", "flying", "anchors", "screens", "stability", "one mesh",
];

const cell = (check) => {
  if (!check) return "–";

  return check.problems.length === 0 ? "ok" : `${check.problems.length} wrong`;
};

const costsOf = ({ budgets }) =>
  budgets?.triangles === undefined
    ? {}
    : {
        triangles: budgets.triangles.toLocaleString("en"),
        draws: budgets.drawCalls,
        textures: `${budgets.textureMegabytes.toFixed(1)} MB`,
      };

/** One line for what is said of every petal, on both sides. */
const gathered = (problems) => {
  const alike = new Map();

  for (const problem of problems) {
    const key = problem.replaceAll(/_([LR]|\d+)(?=[_: ]|$)/g, "_*").replaceAll(/-?\d+(\.\d+)?/g, "#");
    const same = alike.get(key);

    if (same) same.count++;
    else alike.set(key, { problem, count: 1 });
  }

  return [...alike.values()].map(({ problem, count }) =>
    count > 1 ? `${problem} (and ${count - 1} more like it)` : problem,
  );
};

const levels = values.level ?? (values.stores ? [] : ["0", "1", "2", "3", "4"]);
const results = await runChecks({
  directory: values.models,
  levels: levels.map(Number),
  stores: values.stores || !values.level,
  only: values.only,
});

console.table(
  Object.fromEntries(
    results.map(({ name: file, checks }) => [
      file,
      {
        ...costsOf(checks),
        ...Object.fromEntries(
          COLUMNS.filter((name) => results.some((each) => each.checks[name])).map((name) => [name, cell(checks[name])]),
        ),
      },
    ]),
  ),
);

let count = 0;

for (const { name: file, checks } of results) {
  for (const [name, { problems, notes = [], summary }] of Object.entries(checks)) {
    count += problems.length;

    const lines = values.all ? problems : gathered(problems);
    const shown = values.all ? lines : lines.slice(0, SHOWN_PROBLEMS);

    console.log(`${file} ${name}: ${summary || (problems.length ? "" : "ok")}`);
    for (const problem of shown) console.log(`  ✗ ${problem}`);
    if (shown.length < lines.length) console.log(`  … ${lines.length - shown.length} more, with --all`);
    for (const note of notes) console.log(`  · ${note}`);
  }
}

console.log(count === 0 ? "Everything holds." : `${count} problems.`);
process.exitCode = count === 0 ? 0 : 1;
