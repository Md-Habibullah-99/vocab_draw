import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Two build targets:
//  - default (`npm run build`): GitHub Pages, served from /vocab_draw/
//  - `vite build --mode android` (`npm run build:android`): the Capacitor
//    app, where the files are served from the root of the app's WebView.
// main.jsx reads the router's basename from the same value
// (import.meta.env.BASE_URL), so the two can never disagree.
export default defineConfig(({ mode }) => ({
  plugins: [react()],
  base: mode === "android" ? "/" : "/vocab_draw",
}));
