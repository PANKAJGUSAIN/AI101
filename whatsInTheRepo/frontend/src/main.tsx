import { StrictMode } from "react";
import { createRoot } from "react-dom/client";

import App from "./App";

import "@fontsource-variable/geist";
import "@fontsource/ibm-plex-mono/latin-400.css";
import "./index.scss";

const rootElement = document.getElementById("root");

if (!rootElement) {
  throw new Error("Root element was not found.");
}

createRoot(rootElement).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
