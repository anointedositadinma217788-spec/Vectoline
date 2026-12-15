import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv, type Plugin } from 'vite'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, normalize, sep } from 'node:path'

// pdf.js runtime data (character maps, the 14 standard fonts, JPEG2000/JBIG2
// decoders, an ICC profile) served from OUR origin at /pdfjs/: the PDF
// importer never fetches anything from a third party. Dev: a middleware
// reading node_modules; build: the same files emitted into dist/pdfjs/.
const PDFJS_DATA = ['cmaps', 'standard_fonts', 'wasm', 'iccs']
const PDFJS_ROOT = join(process.cwd(), 'node_modules', 'pdfjs-dist')
const PDFJS_TYPES: Record<string, string> = {
  '.bcmap': 'application/octet-stream', '.pfb': 'application/octet-stream', '.ttf': 'font/ttf',
  '.otf': 'font/otf', '.wasm': 'application/wasm', '.icc': 'application/vnd.iccprofile', '.mjs': 'text/javascript',
}
function pdfjsData(): Plugin {
  let base = '/'
  return {
    name: 'vectorline-pdfjs-data',
    configResolved(c) {
      base = c.base
    },
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = (req.url ?? '').split('?')[0]
        const prefix = `${base}pdfjs/`
        if (!url.startsWith(prefix)) return next()
        const rel = decodeURIComponent(url.slice(prefix.length))
        const top = rel.split('/')[0]
        const file = normalize(join(PDFJS_ROOT, rel))
        // only the four data folders, never a path that climbs out of them
        if (!PDFJS_DATA.includes(top) || !file.startsWith(join(PDFJS_ROOT, top) + sep)) return next()
        try {
          if (!statSync(file).isFile()) return next()
          const ext = file.slice(file.lastIndexOf('.')).toLowerCase()
          res.setHeader('Content-Type', PDFJS_TYPES[ext] ?? 'application/octet-stream')
          res.setHeader('Cache-Control', 'public, max-age=86400')
          res.end(readFileSync(file))
        } catch {
          next()
        }
      })
    },
    generateBundle() {
      for (const dir of PDFJS_DATA) {
        const abs = join(PDFJS_ROOT, dir)
        for (const name of readdirSync(abs)) {
          if (!statSync(join(abs, name)).isFile()) continue
          this.emitFile({ type: 'asset', fileName: `pdfjs/${dir}/${name}`, source: readFileSync(join(abs, name)) })
        }
      }
    },
  }
}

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
    plugins: [react(), pdfjsData()],
    // Fast boot: pre-bundle every dependency when the server starts instead of
    // discovering them on the first page load (discovery re-optimizes and
    // force-reloads the tab). jspdf is imported lazily on PDF export, so
    // without this the FIRST export in a session reloaded the page.
    optimizeDeps: {
      include: ["react", "react-dom", "react-dom/client", "zustand", "framer-motion", "lucide-react", "polygon-clipping", "jspdf", "svg2pdf.js", "pdfjs-dist"],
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
