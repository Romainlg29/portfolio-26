import { useRoute } from "@/router";

/**
 * Whether the visitor sits at the computer, reading one of its screens: only
 * then do the desk's keyboard and mouse follow their hands.
 */
export const useIsAtComputer = (): boolean => useRoute().station === "console";
