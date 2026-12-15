// The PDF import dialog is app-level (it outlives the switch from Home to
// the editor when the imported project opens): this tiny store summons it.
// Kept free of pdf.js so the main chunk never pulls the engine in.
import { create } from "zustand";
import type { Detection } from "./detect";

interface PdfImportState {
  file: File | null;
  detection: Detection | null;
  open: (file: File, detection: Detection) => void;
  close: () => void;
}

export const usePdfImport = create<PdfImportState>((set) => ({
  file: null,
  detection: null,
  open: (file, detection) => set({ file, detection }),
  close: () => set({ file: null, detection: null }),
}));
