import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

// Cross-origin isolation: lets the background remover's WebAssembly runtime
// use several CPU threads (SharedArrayBuffer). "credentialless" keeps
// cross-origin images (Unsplash), fonts and model files loading without
// CORP headers. Same headers in vercel.json for production.
const ISOLATION_HEADERS = {
  "Cross-Origin-Opener-Policy": "same-origin",
  "Cross-Origin-Embedder-Policy": "credentialless",
};

// https://vite.dev/config/
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const port = [env.JIMOO_PORT, env.PORT, '8787']
    .map(Number)
    .find((n) => Number.isInteger(n) && n > 0 && n < 65536) ?? 8787;
  return {
    plugins: [react()],
    // Fast boot: pre-bundle every dependency when the server starts instead of
    // discovering them on the first page load (discovery re-optimizes and
    // force-reloads the tab). jspdf is imported lazily on PDF export, so
    // without this the FIRST export in a session reloaded the page.
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "zustand", "framer-motion", "lucide-react", "polygon-clipping", "jspdf", "svg2pdf.js"],
    },
    server: {
      // The watcher opens a native handle per file at startup and blocks the
      // event loop meanwhile — every first request waits on it. Only src/,
      // public/ and root configs feed the page; skip everything else
      // (bench/ once held 27k leftover browser-profile files = ~50s boots).
      watch: {
        ignored: ["**/bench/**", "**/dist/**", "**/server/**", "**/docs/**", "**/tasks/**", "**/.tmp-*/**", "**/.agents/**", "**/.claude/**"],
      },
      // pre-transform the app shell while the browser is still opening
      warmup: { clientFiles: ["./src/main.tsx", "./src/App.tsx", "./src/ui/CanvasViewport.tsx", "./src/ui/RightDock.tsx", "./src/ui/HomeScreen.tsx"] },
      proxy: {
        "/api": `http://127.0.0.1:${port}`,
      },
      headers: ISOLATION_HEADERS,
    },
    preview: { headers: ISOLATION_HEADERS },
  };
})
