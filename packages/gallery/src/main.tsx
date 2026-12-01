import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import { App } from "./app.tsx";
import "./styles.css";

const root = document.getElementById("app");
if (!root) {
  throw new Error("Missing #app mount point");
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
