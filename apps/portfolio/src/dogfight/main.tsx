import "@fontsource/b612/latin-400.css";
import "@fontsource/b612-mono/latin-400.css";
import { createRoot } from "react-dom/client";
import { DogfightView } from "./DogfightView";

createRoot(document.querySelector("#dogfight")!).render(<DogfightView />);
