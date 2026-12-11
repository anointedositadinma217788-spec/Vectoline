import './index.css'
import { initTheme } from './ui/theme'
import { startViewportSync } from './ui/viewport'
import { hydrateAppStorage } from './store/appStorage'

// theme first: no flash of the wrong theme on load
initTheme();
// phone / tablet / desktop + coarse pointer → <html data-vp data-coarse>
startViewportSync();

// projects, autosave and chats live in IndexedDB (300 MB, appStorage.ts):
// load them into memory before any store reads storage, then start the app.
// hydrateAppStorage never throws (it falls back to localStorage).
void hydrateAppStorage().then(() => import('./boot'))
