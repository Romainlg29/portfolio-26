import { once } from "@/scene/once";
import { loadRules } from "../flight/loadRules";
import { serverAddress } from "../serverAddress";
import { Dogfight } from "./Dogfight";

/** The one dogfight of the page, once its rules are here. */
export const loadDogfight = once(
  async () => new Dogfight(await loadRules(), serverAddress()),
);
