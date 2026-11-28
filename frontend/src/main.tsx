import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";

import App from "./App";
import { MetaProvider } from "./lib/MetaProvider";
import { ToastProvider } from "./lib/ToastProvider";
import "./styles/tokens.css";
import "./styles/base.css";
import "./styles/ui.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <BrowserRouter>
      <ToastProvider>
        <MetaProvider>
          <App />
        </MetaProvider>
      </ToastProvider>
    </BrowserRouter>
  </StrictMode>,
);
