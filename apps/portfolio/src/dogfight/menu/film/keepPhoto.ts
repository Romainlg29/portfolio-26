import type { ClipStudio } from "../../clips/ClipStudio";

const isTouched = (): boolean => matchMedia("(pointer: coarse)").matches;

/**
 * Takes a picture of the replay and hands it over: to the phone's own sheet, or
 * else as a file.
 * @returns Whether that failed
 */
export const keepPhoto = async (clips: ClipStudio): Promise<boolean> => {
  const photo = await clips.photograph();

  if (isTouched() && navigator.canShare?.({ files: [photo] })) {
    try {
      await navigator.share({ files: [photo] });
    } catch {
      // The visitor thought better of it
    }

    return false;
  }

  const address = URL.createObjectURL(photo);
  const link = document.createElement("a");

  link.href = address;
  link.download = photo.name;
  link.click();
  // The browser has begun to save it by then
  setTimeout(() => URL.revokeObjectURL(address), 10_000);

  return false;
};
