/**
 * The combat server's address, or null for a site that has none: it is given
 * as it is built, in `VITE_COMBAT_SERVER`, and then there is only training.
 */
export const serverAddress = (): string | null => {
  const address: unknown = import.meta.env.VITE_COMBAT_SERVER;

  return typeof address === "string" && address !== "" ? address : null;
};
