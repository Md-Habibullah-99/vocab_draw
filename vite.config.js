import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Build targets:
//  - Vercel: website at / and backend (api/) at /api, on the same address
//  - `npm run build` elsewhere: GitHub Pages, served from /vocab_draw/
//  - `vite build --mode android` (`npm run build:android`): the Capacitor
//    app, where the files are served from the root of the app's WebView.
//    It needs VITE_API_URL to find the backend.
// main.jsx reads the router's basename from the same value
// (import.meta.env.BASE_URL), so the two can never disagree.
export default defineConfig(({ mode, command }) => {
  const onVercel = !!process.env.VERCEL && mode !== "android";
  return {
    plugins: [react()],
    base: onVercel || mode === "android" ? "/" : "/vocab_draw",
    // Tells utils/cloudApi.js that /api on this same address is the backend.
    define: { __SAME_ORIGIN_API__: JSON.stringify(onVercel || command === "serve") },
    server: { proxy: { "/api": "http://localhost:3000" } }, // npm run api
  };
});
