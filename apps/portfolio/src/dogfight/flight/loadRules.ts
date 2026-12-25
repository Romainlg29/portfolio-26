import { once } from "@/scene/once";
import { Rules } from "./Rules";
import url from "./rules.wasm?url";

/** Fetches the rules, once. */
export const loadRules = once(async (): Promise<Rules> => {
  const { instance } = await WebAssembly.instantiateStreaming(fetch(url));

  return new Rules(instance);
});
