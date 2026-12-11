// The editor view, loaded as its own chunk (App.tsx lazy-imports it): a
// visit that opens on Home never downloads the canvas, the dock or the AI.
import TopBar from "./TopBar";
import OptionsBar from "./OptionsBar";
import LeftRail from "./LeftRail";
import CanvasViewport from "./CanvasViewport";
import RightDock from "./RightDock";
import ColorBar from "./ColorBar";
import StatusBar from "./StatusBar";
import BgRemovalHost from "./BgRemovalHost";
import ImageEditorHost from "./ImageEditor";
import PhoneBar from "./phone/PhoneBar";
import { useViewport } from "./viewport";
import PerfMeter from "./PerfMeter";

export default function EditorShell() {
  // phone: top bar + canvas + the bottom stack (tools / contextual row / nav)
  // with Design, Colour, Jimoo, Photos and Brand as bottom sheets. Tablet and
  // desktop keep the grid: rail, options bar, dock, colour bar, status bar.
  if (useViewport().mode === "phone") {
    return (
      <>
        <TopBar />
        <CanvasViewport />
        <PhoneBar />
        <BgRemovalHost />
        <ImageEditorHost />
        <PerfMeter />
      </>
    );
  }
  return (
    <>
      <TopBar />
      <OptionsBar />
      <LeftRail />
      <CanvasViewport />
      <RightDock />
      <ColorBar />
      <StatusBar />
      <BgRemovalHost />
      <ImageEditorHost />
      <PerfMeter />
    </>
  );
}
