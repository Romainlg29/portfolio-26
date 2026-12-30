import "@fontsource/b612/latin-400.css";
import "@fontsource/b612-mono/latin-400.css";
import { createRoot } from "react-dom/client";
import { listenForGrant } from "@/headset/granted";
import { openHandover } from "@/headset/handover";
import { liftLoading, reportLoading, showShare } from "@/shell/loadingScreen";
import { loadDogfight } from "./combat/loadDogfight";
import { DogfightView } from "./DogfightView";

/** How far the loading is at each step before the models, about as their bytes are. */
const SCRIPTS_SHARE = 0.25;
const RULES_SHARE = 0.4;

listenForGrant();
openHandover();

const root = createRoot(document.querySelector("#dogfight")!);

// Only who asks for it downloads it
if (new URLSearchParams(location.search).has("ticks")) {
  const { TrialPage } = await import("./haptics/trials/TrialPage");

  liftLoading();
  root.render(<TrialPage />);
} else {
  // The scripts are here, then the rules, then the models
  showShare(SCRIPTS_SHARE);
  reportLoading({ lastWords: "Closing the canopy", from: RULES_SHARE });
  root.render(<DogfightView />);

  try {
    await loadDogfight();
    showShare(RULES_SHARE);
  } catch {
    // The picture says so itself
  }
}
