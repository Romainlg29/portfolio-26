/**
 * Reads an image off the page's own thread, laid out as glTF's are. By its
 * bytes: Chrome 159 fails to make a `blob()` of a file that is preloaded and
 * still on its way, which took the hangar down on a slow connection.
 */
export const readImage = async (url: string): Promise<ImageBitmap> => {
  const response = await fetch(url);

  if (!response.ok) throw new Error(`${url}: ${response.status}`);

  const type = response.headers.get("content-type") ?? "";

  return createImageBitmap(new Blob([await response.arrayBuffer()], { type }), {
    colorSpaceConversion: "none",
    premultiplyAlpha: "none",
  });
};
