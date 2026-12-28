import { once } from "@/scene/once";
import { fetchModel } from "./fetchModel";
import modelUrl from "./pilot.bin?url";
import { Rules } from "./Rules";
import url from "./rules.wasm?url";

/** Fetches the rules and what the trained bot flies by, once. */
export const loadRules = once(async (): Promise<Rules> => {
  const [{ instance }, model] = await Promise.all([
    WebAssembly.instantiateStreaming(fetch(url)),
    fetchModel(modelUrl),
  ]);
  const rules = new Rules(instance);

  if (model) rules.learn(model);

  return rules;
});
