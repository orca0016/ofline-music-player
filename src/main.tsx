import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import "./light-theme.css";
import "./layer-motion.css";
import App from "./App";
import { useLib } from "./store/library";

const theme = useLib.getState().settings.theme || "dark";
document.documentElement.dataset.theme = theme === "system" ? (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark") : theme;

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
