import { Landing } from "../src/dogfight/airfields/Landing";
import { Approach } from "@/dogfight/airfields/Approach";

/** What a fight knows of airfields where there are none, over the sea. */
export const createEmptyApproach = (): Approach => new Approach([], () => 0);

/**
 * What the rules' exports need for the page to read that there are none: where
 * their text lies, and how many bytes of it there are.
 */
export const createEmptyAirfields = () => {
  const memory = new WebAssembly.Memory({ initial: 1 });

  return {
    memory,
    text: () => 1024,
    ground_height: () => 0,
    airfields: () =>
      new TextEncoder().encodeInto("[]", new Uint8Array(memory.buffer, 1024))
        .written,
  };
};

/** A landing in which nothing touches the ground. */
export const createQuietLanding = (): Landing => new Landing(() => -Infinity);
