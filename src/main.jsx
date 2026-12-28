import React from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import App from "./App";
import { ToastProvider } from "./components/ui/Toast";
import { ConfirmProvider } from "./components/ui/Confirm";
// Self-hosted fonts (only the weights the design uses). Bundled so the
// app needs no network for them — important for the Android build.
import "@fontsource/fraunces/500.css";
import "@fontsource/fraunces/600.css";
import "@fontsource/fraunces/700.css";
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/500.css";
import "./index.css";

// Vite's BASE_URL ends with "/" ("/vocab_draw/" or "/"); the router wants
// it without the trailing slash, and "/" for the root.
const ROUTER_BASENAME = import.meta.env.BASE_URL.replace(/\/+$/, "") || "/";

const root = createRoot(document.getElementById("root"));
root.render(
  <React.StrictMode>
    {/* basename makes the build's base path ("/vocab_draw" on GitHub
        Pages, "/" in the Android app — see vite.config.js) the app's
        effective root: every route defined in App.jsx (e.g. "/",
        "/add-words") is served under it, and every <Link>/navigate("/")
        call resolves against it automatically. */}
    <BrowserRouter basename={ROUTER_BASENAME}>
      <ToastProvider>
        <ConfirmProvider>
          <App />
        </ConfirmProvider>
      </ToastProvider>
    </BrowserRouter>
  </React.StrictMode>
);
