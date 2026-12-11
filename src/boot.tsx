// boot.tsx — everything that reads saved projects/chats. Imported by
// main.tsx only AFTER hydrateAppStorage(): the stores read storage at import.
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { startSettingsBridge } from './settings/bridge'
import App from './App'
import ErrorBoundary from './ui/ErrorBoundary'
import { restoreAutosave, startAutosave } from './store/persist'
import { startFontSync } from './canvas/fontSync'

// saved settings → editor defaults (and keep them in sync both ways)
startSettingsBridge();
restoreAutosave();
startAutosave();
// catalog fonts the document uses load from the CDN, then texts re-measure
startFontSync();

// offline app shell (public/sw.js): production builds on https/localhost only;
// the dev server must never be cached under Vite's hot reload
if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
  // boot.tsx loads after IndexedDB: the page may have finished loading already
  const registerWorker = () => {
    navigator.serviceWorker
      .register('/sw.js')
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        // the first visit loaded the bundles before the worker existed: hand
        // it this build's files so the app also opens offline after one visit.
        // The entry script's hashed name identifies the build.
        const urls = performance.getEntriesByType('resource').map((r) => r.name).filter((u) => u.includes('/assets/'))
        const entry = document.querySelector<HTMLScriptElement>('script[type="module"][src*="/assets/"]')?.src ?? ''
        if (entry) urls.push(entry)
        reg.active?.postMessage({ type: 'build', build: entry || String(urls.length), urls })
      })
      .catch(() => {
        // no offline support; the app works the same online
      })
  }
  if (document.readyState === 'complete') registerWorker()
  else window.addEventListener('load', registerWorker)
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
)
