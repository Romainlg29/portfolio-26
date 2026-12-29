/** Puts a text among the visitor's downloads. */
export const keepFile = (name: string, text: string): void => {
  const address = URL.createObjectURL(new Blob([text]));
  const link = document.createElement("a");

  link.href = address;
  link.download = name;
  link.click();
  // Some browsers only fetch it after the click
  setTimeout(() => URL.revokeObjectURL(address), 10_000);
};
