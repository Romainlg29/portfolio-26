import { listenForGrant } from "@/headset/granted";
import { showTextOf } from "@/shell/pageText";
import { showView, viewOf } from "@/shell/view";

listenForGrant();

document.addEventListener("click", (event) => {
  // "Skip to the text": it is laid out before the browser follows the link
  if ((event.target as Element | null)?.closest?.("a[data-view=text]")) {
    void showView("text");
  }
});

// Once the hangar has been left for the text, the addresses it went to are here
addEventListener("popstate", () => void showTextOf(location.pathname));

await showView(viewOf(document.documentElement));

// Last: the browser keeps what came before for them
const { watchVitals } = await import("@/stats/watchVitals");

watchVitals();
