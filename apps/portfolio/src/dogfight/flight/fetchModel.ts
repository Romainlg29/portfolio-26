/** Null if it cannot be had: everything but the trained bot's own way of flying works then. */
export const fetchModel = async (url: string): Promise<Uint8Array | null> => {
  try {
    const response = await fetch(url);

    return response.ok ? new Uint8Array(await response.arrayBuffer()) : null;
  } catch {
    return null;
  }
};
