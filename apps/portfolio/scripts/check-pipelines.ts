// Fails if the hangar makes a pipeline while it is visited: `pnpm check:pipelines [address]`.
// A pipeline made as something is first drawn holds the picture still, for up to a second.
// Build and serve the site first. A machine with no graphics card needs a longer QUIET_SECONDS.
import { type Page, withPage } from "./browser.ts";

const [, , address = "http://localhost:4173"] = process.argv;
const QUIET_MILLISECONDS = Number(process.env.QUIET_SECONDS ?? 5) * 1000;
const LONGEST_WAIT_MILLISECONDS = 240_000;
const STEP_MILLISECONDS = 250;
const SIZE = { width: 480, height: 270 };

const VISITS = [
  "/jet",
  "/cockpit",
  "/doors",
  "/",
  "/projects",
  "/github",
  "/articles",
  "/about",
  "/contact",
];

type Pipeline = { label: string; isSync: boolean; at: number };

/** Runs in the page, before any of its own scripts. */
const watchPipelines = (): void => {
  const made: Pipeline[] = [];
  const note = (label: string, isSync: boolean) =>
    void made.push({ label, isSync, at: performance.now() });

  Object.assign(globalThis, { pipelinesMade: made });

  /** Takes over a method, to note each call before it goes on. */
  const watch = (
    host: object,
    name: string,
    before: (first: unknown) => void,
  ) => {
    const methods = host as Record<string, (...all: unknown[]) => unknown>;
    const method = methods[name]!;

    methods[name] = function (this: unknown, ...all) {
      before(all[0]);

      return method.apply(this, all);
    };
  };
  const labelOf = (asked: unknown) =>
    (asked as { label?: string }).label ?? "without a name";

  if ("GPUDevice" in globalThis) {
    const device = (
      globalThis as unknown as { GPUDevice: { prototype: object } }
    ).GPUDevice.prototype;

    watch(device, "createRenderPipeline", (asked) =>
      note(labelOf(asked), true),
    );
    watch(device, "createRenderPipelineAsync", (asked) =>
      note(labelOf(asked), false),
    );
  }
  // Whether it is waited for shows only later: made late, it counts as held
  watch(WebGL2RenderingContext.prototype, "linkProgram", () =>
    note("a WebGL program", true),
  );
};

const wait = (milliseconds: number) =>
  new Promise((resolve) => {
    setTimeout(resolve, milliseconds);
  });

const readMade = (page: Page) =>
  page.evaluate<Pipeline[]>("globalThis.pipelinesMade");

/** Waits for something to be true in the page. */
const waitFor = async (page: Page, condition: string): Promise<void> => {
  const end = Date.now() + LONGEST_WAIT_MILLISECONDS;

  while (Date.now() < end) {
    // A page still on its way to the address cannot answer
    const isTrue = await page.evaluate<boolean>(condition).catch(() => false);

    if (isTrue) return;
    await wait(STEP_MILLISECONDS);
  }

  throw new Error(`Never true: ${condition}\n${page.complaints.join("\n")}`);
};

/** Waits until no pipeline has been made for a while. */
const settle = async (page: Page): Promise<void> => {
  const isBusy = () =>
    page.evaluate<boolean>(
      `performance.now() - Math.max(0, ...globalThis.pipelinesMade.map(({ at }) => at)) < ${QUIET_MILLISECONDS}`,
    );

  await wait(QUIET_MILLISECONDS);
  while (await isBusy()) await wait(STEP_MILLISECONDS);
};

/** Waits for a few pictures, and for the camera to be nearly there. */
const look = async (page: Page): Promise<void> => {
  await page.evaluate(
    "new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))",
  );
  await wait(STEP_MILLISECONDS * 6);
};

const goTo = async (page: Page, path: string): Promise<void> => {
  await page.evaluate(
    `history.pushState(null, "", ${JSON.stringify(path)}); dispatchEvent(new PopStateEvent("popstate"))`,
  );
  await look(page);
};

/** Presses all there is to press on the jet's panel, one after the other. */
const pressAll = async (page: Page): Promise<void> => {
  const controls = `[...document.querySelectorAll(".panel :is(button, input):not(:disabled)")]`;

  // Its code is only fetched now
  await waitFor(page, `${controls}.length > 0`);

  const count = await page.evaluate<number>(`${controls}.length`);

  console.log(`  pressing ${count} controls`);
  for (let index = 0; index < count; index += 1) {
    await page.evaluate(`${controls}[${index}]?.click()`);
    await look(page);
  }
};

const visitAll = async (page: Page): Promise<void> => {
  for (const path of VISITS) {
    await goTo(page, path);
    if (path === "/jet") await pressAll(page);
  }
};

const check = async (page: Page, query: string): Promise<boolean> => {
  await page.send("Log.enable");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(${watchPipelines.toString()})()`,
  });
  await page.send("Page.navigate", { url: `${address}/?view=hangar${query}` });

  await waitFor(page, `"ready" in document.documentElement.dataset`);

  const ready = await page.evaluate<number>("performance.now()");
  const atFirst = await readMade(page);

  console.log(`${query}: ready in ${Math.round(ready)} ms`);
  await settle(page);

  const whenWarm = await readMade(page);

  console.log(`  warm with ${whenWarm.length} pipelines`);

  await visitAll(page);

  const late = (await readMade(page)).slice(whenWarm.length);
  const isWebGl = query.includes("webgl");
  const early = isWebGl ? [] : atFirst.filter(({ isSync }) => isSync);
  const unused = page.complaints.filter((text) => text.includes("preload"));

  console.log(
    `  ${atFirst.length} for the first picture, ` +
      `${whenWarm.length - atFirst.length} made ahead, ${late.length} while visiting`,
  );
  for (const { label } of early) console.error(`  held the load: ${label}`);
  for (const { label } of late) console.error(`  made too late: ${label}`);
  for (const text of unused) console.error(`  ${text}`);

  return early.length + late.length + unused.length === 0;
};

for (const query of [
  "&quality=high",
  "&quality=low",
  "&quality=high&renderer=webgl",
]) {
  await withPage(SIZE, async (page) => {
    if (!(await check(page, query))) process.exitCode = 1;
  });
}
