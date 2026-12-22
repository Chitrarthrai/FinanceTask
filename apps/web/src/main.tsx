import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ApiProvider } from "@financetask/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter } from "react-router-dom";
import { App } from "./App";
import { api } from "./lib/api";
import { PrefsProvider } from "./lib/prefs";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={new QueryClient()}>
      <ApiProvider client={api}>
        <PrefsProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </PrefsProvider>
      </ApiProvider>
    </QueryClientProvider>
  </StrictMode>,
);
