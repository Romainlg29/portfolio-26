import { once } from "@/scene/once";
import { fetchModel } from "./fetchModel";
import gunsUrl from "./guns.bin?url";
import modelUrl from "./pilot.bin?url";
import { Rules } from "./Rules";
import url from "./rules.wasm?url";

/** Fetches the rules and what the trained bot flies by, once. */
export const loadRules = once(async (): Promise<Rules> => {
  const [{ instance }, model, guns] = await Promise.all([
    WebAssembly.instantiateStreaming(fetch(url)),
    fetchModel(modelUrl),
    fetchModel(gunsUrl),
  ]);
  const rules = new Rules(instance);

  if (model) rules.learn(model);
  if (guns) rules.learnGuns(guns);

  return rules;
});
