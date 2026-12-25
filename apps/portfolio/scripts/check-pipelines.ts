// Fails if the hangar makes a pipeline while it is visited, which holds the picture still.
// Build and serve the site first, then `pnpm check:pipelines [address]`.
// With no graphics card: QUIET_SECONDS=10, CHROME_FLAGS=--force-prefers-reduced-motion.
import { type Page, withPage } from "./browser.ts";

const [, , address = "http://localhost:4173"] = process.argv;
const QUIET_MILLISECONDS = Number(process.env.QUIET_SECONDS ?? 5) * 1000;
const LONGEST_WAIT_MILLISECONDS = 240_000;
const STEP_MILLISECONDS = 250;
/** Small, to be quick, but with room for the names round the jet. */
const SIZE = { width: 640, height: 480 };

/** The jet's front, bay and rear. */
const SIDES = 3;

const BENCH = "/bench";
const FUELS = 3;

/** The pages of the cockpit that draw more than words, by their tabs' names. */
const SENSOR_PAGES = ["Radar", "Infrared search and track", "Defence"];

/** The jet twice: as it stands, then as the bench leaves it, engines lit. */
const VISITS = [
  "/jet",
  BENCH,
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

/** Runs in the page: a press, or a slider to its end as a hand would. */
const pressOne = (control: HTMLButtonElement | HTMLInputElement | null) => {
  if (!(control instanceof HTMLInputElement)) {
    control?.click();

    return;
  }

  // React only hears of a value that is set past its own setter
  Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!.call(control, control.max);
  control.dispatchEvent(new Event("input", { bubbles: true }));
};

/**
 * Presses all there is to press on the test bench, one after the other, and
 * pushes its sliders to their end. Once the engines run, the throttle goes to
 * the afterburner. The other checklist is left alone: it would stop them. So is
 * what leads away, which is in no section of the bench.
 */
const pressAll = async (page: Page): Promise<void> => {
  const controls = `[...document.querySelectorAll(".bench-keys section :is(button, input)")].filter(({ textContent }) => !textContent.endsWith("checklist"))`;
  const status = `document.querySelector(".bench-keys [role=status]").textContent`;

  // Its code is only fetched now
  await waitFor(page, `${controls}.length > 0`);

  const count = await page.evaluate<number>(`${controls}.length`);

  console.log(`  pressing ${count} controls`);
  for (let index = 0; index < count; index += 1) {
    await page.evaluate(
      `(${pressOne.toString()})(${controls}[${index}] ?? null)`,
    );
    await look(page);
  }

  const path = await page.evaluate<string>("location.pathname");

  if (path !== BENCH) throw new Error(`A press on the bench led to ${path}`);
  // One press may have undone another's
  await page.evaluate(
    `${controls}.find(({ textContent }) => textContent.startsWith("Start the engines"))?.click()`,
  );
  await waitFor(page, `${status}.startsWith("Engines running")`);
  await page.evaluate(
    `(${pressOne.toString()})(document.querySelector("[aria-label=Throttle]"))`,
  );
  await look(page);
  // Each fuel while it burns
  for (let index = 0; index < FUELS; index += 1) {
    await page.evaluate(
      `${controls}.find(({ textContent }) => textContent.startsWith("Fuel:")).click()`,
    );
    await look(page);
  }
};

/** Hangs all there is under a wing, one load after the other. */
const hangAll = async (page: Page): Promise<void> => {
  const label = `document.querySelector(".hardpoint[aria-expanded]")`;
  const loads = `[...document.querySelectorAll(".store-choice [aria-pressed]")]`;
  const click = async (control: string) => {
    await page.evaluate(`${control}?.click()`);
    await look(page);
  };

  await waitFor(page, `${label} !== null`);
  await click(label);

  const count = await page.evaluate<number>(`${loads}.length`);

  console.log(`  hanging ${count} loads`);
  for (let index = 0; index < count; index += 1) {
    await click(`${loads}[${index}]`);
    // The choice has shut its list
    if (index < count - 1) await click(label);
  }
};

/** Shows each sensor's page on the cockpit's wide screen. */
const showSensors = async (page: Page): Promise<void> => {
  for (const name of SENSOR_PAGES) {
    const tab = `[...document.querySelectorAll(".cockpit-keys section button")].find(({ textContent }) => textContent.startsWith("${name}"))`;

    // The screens are dark until the jet has power
    await waitFor(page, `${tab} !== undefined`);
    await page.evaluate(`${tab}.click()`);
    await look(page);
  }
};

/** Goes all the way round the jet. */
const goRound = async (page: Page): Promise<void> => {
  for (let side = 0; side < SIDES; side += 1) {
    await page.evaluate(
      `dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight" }))`,
    );
    await look(page);
  }
};

const visitAll = async (page: Page): Promise<void> => {
  for (const [index, path] of VISITS.entries()) {
    await goTo(page, path);
    if (path === BENCH) await pressAll(page);
    if (path === "/cockpit") await showSensors(page);
    if (path === "/jet" && index === 0) await hangAll(page);
    if (path === "/jet") await goRound(page);
  }
};

const check = async (page: Page, query: string): Promise<boolean> => {
  await page.send("Log.enable");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Network.enable");
  await page.send("Network.setBlockedURLs", { urls: ["*analytics*"] });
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
