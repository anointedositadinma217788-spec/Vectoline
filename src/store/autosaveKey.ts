/** The one storage slot (IndexedDB via appStorage) the editor boots from. Every writer (debounced
 *  autosave, goHome, Open .vl, Save .vl) goes through writeAutosave so a
 *  quarantined save can never be overwritten by the next flush. */
import { appStorage } from "./appStorage";

export const AUTOSAVE_KEY = "vectoline.doc.v1";

let locked = false;

/** restoreAutosave rejected the saved doc AND could not back it up (storage
 *  full): KEY holds the only copy, so writes pause until the user recovers it. */
export function lockAutosave() {
  locked = true;
}

export function unlockAutosave() {
  locked = false;
}

export function autosaveLocked(): boolean {
  return locked;
}

let lastOk = true;

/** Did the most recent writeAutosave land? (Ctrl+S saves through the
 *  library and must stay dirty when the boot slot was not refreshed.) */
export function lastAutosaveOk(): boolean {
  return lastOk;
}

/** Returns false when the write was refused (locked) or failed (quota). */
export function writeAutosave(json: string): boolean {
  lastOk = false;
  if (locked) return false;
  try {
    appStorage.setItem(AUTOSAVE_KEY, json);
    lastOk = true;
    return true;
  } catch {
    return false;
  }
}
