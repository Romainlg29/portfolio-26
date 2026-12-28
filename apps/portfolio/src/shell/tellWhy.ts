const LONGEST = 160;

/** Says over the text why it is there, and how to ask for the hangar again. */
export const tellWhy = (error: unknown): void => {
  const note = document.createElement("p");
  const again = document.createElement("a");
  const reason = error instanceof Error ? error.message : String(error);

  again.href = "?view=hangar";
  again.textContent = "Try again";
  note.className = "hangar-note";
  note.setAttribute("role", "status");
  note.append(
    "The 3D hangar could not open here. ",
    again,
    ` (${reason.slice(0, LONGEST)})`,
  );
  document.querySelector("#document")?.before(note);
};
