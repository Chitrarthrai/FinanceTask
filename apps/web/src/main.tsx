import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { allowRenewal, ApiProvider } from "@financetask/api";
import { QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { api } from "./lib/api";
import { followSession } from "./lib/lastCopy";
import { PrefsProvider } from "./lib/prefs";
import { queryClient } from "./lib/queryClient";
import "./index.css";

followSession(api, queryClient);
// Before the first render, so it runs before everything that loads again on the same event.
window.addEventListener("online", () => allowRenewal(api));
if (import.meta.env.PROD && "serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => {});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <ApiProvider client={api}>
        <PrefsProvider>
          <BrowserRouter useTransitions={false}>
            <App />
          </BrowserRouter>
        </PrefsProvider>
      </ApiProvider>
    </QueryClientProvider>
  </StrictMode>,
);
