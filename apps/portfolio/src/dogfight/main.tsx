import "@fontsource/b612/latin-400.css";
import "@fontsource/b612-mono/latin-400.css";
import { createRoot } from "react-dom/client";
import { listenForGrant } from "@/headset/granted";
import { DogfightView } from "./DogfightView";

listenForGrant();

const root = createRoot(document.querySelector("#dogfight")!);

// Only who asks for it downloads it
if (new URLSearchParams(location.search).has("ticks")) {
  const { TrialPage } = await import("./haptics/trials/TrialPage");

  root.render(<TrialPage />);
} else {
  root.render(<DogfightView />);
}
