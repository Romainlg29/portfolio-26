import { showView, viewOf } from "@/shell/view";
import { currentRoute } from "@/router";

/** Opens the text at the project or the article the address names. */
const scrollToRoute = (): void => {
  const { page, slug } = currentRoute();
  const anchor = slug ?? page;

  if (anchor === null || location.hash !== "") return;

  document.querySelector(`#${CSS.escape(anchor)}`)?.scrollIntoView();
};

document.addEventListener("click", (event) => {
  // "Skip to projects": the text is laid out before the browser follows the link
  if ((event.target as Element | null)?.closest?.("a[data-view=text]")) {
    void showView("text");
  }
});

const view = viewOf(document.documentElement);

void showView(view);
if (view === "text") scrollToRoute();
