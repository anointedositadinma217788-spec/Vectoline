import { useDoc } from "../store/doc";

export default function StatusBar() {
  const camera = useDoc((s) => s.camera);
  const cursor = useDoc((s) => s.cursor);
  const sel = useDoc((s) => s.selection.length);
  const page = useDoc((s) => s.page);
  // flashStatus lines: the Jimoo panel shows them while it's open; any other
  // tab (or a collapsed dock) would hide them, so they land here instead
  const msg = useDoc((s) => s.jimooError);
  const panelShows = useDoc((s) => s.dockOpen && s.dockTab === "jimoo");
  return (
    <footer className="vl-status">
      <span>{Math.round(camera.zoom * 100)}%</span>
      <span>{page.name} · {page.w}×{page.h}</span>
      <span>{sel === 0 ? "Nothing selected" : `${sel} selected`}</span>
      <span className="vl-status-msg" role="status">{msg && !panelShows ? msg : ""}</span>
      <span className="right">x {Math.round(cursor.x)} · y {Math.round(cursor.y)}</span>
    </footer>
  );
}
