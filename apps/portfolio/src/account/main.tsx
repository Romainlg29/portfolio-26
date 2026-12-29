import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AccountPage } from "./AccountPage";

createRoot(document.querySelector("#account")!).render(
  <StrictMode>
    <AccountPage />
  </StrictMode>,
);
