const STORAGE_KEY = "dogfight-token";

/** Who the pilot of this browser is to the server, as an earlier visit was told. */
export const readToken = (): string | null => {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
};

/** Keeps who the pilot is, for a visit to come, if the browser lets it. */
export const keepToken = (token: string): void => {
  try {
    localStorage.setItem(STORAGE_KEY, token);
  } catch {
    // The rating then lasts as long as the page
  }
};

/** Once there is an account for that pilot, it opens nothing any more. */
export const dropToken = (): void => {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Nor was there one
  }
};
