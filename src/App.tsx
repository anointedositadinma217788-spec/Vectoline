import { Suspense, lazy, useEffect } from "react";
import { LazyMotion, domAnimation } from "framer-motion";
import ErrorBoundary from "./ui/ErrorBoundary";
import { useLibrary } from "./store/library";
import { useSettings } from "./settings/store";
import { usePdfImport } from "./fileengine/importState";
// Stylesheets are imported HERE, not by their components: CSS order follows
// import order, and the views below are lazy chunks whose CSS would otherwise
// be appended after the skin. index.css loads first (main.tsx); the skin must
// be last so it wins over every component sheet.
import "./ui/brand/prism.css";
import "./ui/settings/settings.css";
import "./ui/jimoo/jimoo.css";
import "./ui/design/design.css";
import "./ui/photos/photos.css";
import "./ui/home/home.css";
import "./ui/phone/phone.css";
import "./ui/skin.css";
import "./ui/brand/prismlab.css";

// Home and the editor are separate chunks: the last view is remembered, so a
// visit needs only one of them. Settings is opened rarely.
const HomeScreen = lazy(() => import("./ui/HomeScreen"));
const EditorShell = lazy(() => import("./ui/EditorShell"));
const SettingsPage = lazy(() => import("./ui/settings/SettingsPage"));
// PDF / Illustrator import (with pdf.js): loaded only when such a file is opened
const PdfImportDialog = lazy(() => import("./ui/PdfImportDialog"));

const loading = <div className="vl-loading" aria-busy="true" />;

export default function App() {
  const view = useLibrary((s) => s.view);
  const settingsOpen = useSettings((s) => s.open);
  const pdfFile = usePdfImport((s) => s.file);

  // Ctrl/Cmd + , opens Settings from anywhere (toggles closed when open)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "," || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      const s = useSettings.getState();
      if (s.open) s.closeSettings();
      else s.openSettings();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  const settings = settingsOpen ? (
    <ErrorBoundary what="settings">
      <Suspense fallback={null}>
        <SettingsPage />
      </Suspense>
    </ErrorBoundary>
  ) : null;
  // app-level: it stays up while the imported project opens in the editor
  const pdfImport = pdfFile ? (
    <ErrorBoundary what="the PDF import">
      <Suspense fallback={null}>
        <PdfImportDialog />
      </Suspense>
    </ErrorBoundary>
  ) : null;
  // LazyMotion + `m` components: only the DOM animation features ship, not the
  // whole of framer-motion (every motion.* file imports `m as motion`)
  return (
    <LazyMotion features={domAnimation} strict>
      {view === "home" ? (
        <div className="vl-home-shell">
          <ErrorBoundary what="the home page">
            <Suspense fallback={loading}>
              <HomeScreen />
            </Suspense>
          </ErrorBoundary>
          {settings}
          {pdfImport}
        </div>
      ) : (
        <div className="vl-shell">
          <ErrorBoundary what="the editor">
            <Suspense fallback={loading}>
              <EditorShell />
            </Suspense>
          </ErrorBoundary>
          {settings}
          {pdfImport}
        </div>
      )}
    </LazyMotion>
  );
}
