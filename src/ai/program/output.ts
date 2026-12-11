// What a program run may hand to the canvas: the document validator
// (isValidObjectList — the exact rules a save/paste must pass) plus the
// program-only rules: catalog photos only, frames that exist, ≤ maxObjects.
import { isValidObjectList } from "../../store/persist";
import { PHOTOS } from "../../canvas/templates/kit/index";
import type { VecObject } from "../../canvas/types";
import type { ProgramError } from "./types";

let catalog: Set<string> | null = null;
const catalogSrcs = () => (catalog ??= new Set(PHOTOS.map((p) => p.full)));

const label = (o: Record<string, unknown>, i: number) =>
  `object ${i}${typeof o.name === "string" ? ` "${o.name.slice(0, 40)}"` : ""} (${typeof o.kind === "string" ? o.kind.slice(0, 16) : "no kind"})`;

const num = (v: unknown, lo: number, hi: number) => typeof v === "number" && Number.isFinite(v) && v >= lo && v <= hi;

/** A readable reason for the validator's verdict (the validator decides). */
function hint(o: Record<string, unknown>): string {
  if (!num(o.x, -100000, 100000) || !num(o.y, -100000, 100000)) return "position is off the canvas";
  if (!num(o.w, 0, 10000) || !num(o.h, 0, 10000)) return "size must be 0–10000 px";
  if (o.kind === "text" && !num(o.fontSize, 1, 1000)) return "fontSize must be 1–1000";
  if (o.rotation !== undefined && !num(o.rotation, -3600, 3600)) return "rotation is out of range";
  if (o.opacity !== undefined && !num(o.opacity, 0, 100)) return "opacity must be 0–100";
  if (typeof o.id !== "string" || !o.id) return "missing id";
  return "it breaks the document rules (fields, colours or sizes)";
}

export function checkOutput(list: object[], maxObjects: number): { ok: true; objects: VecObject[] } | { ok: false; error: ProgramError } {
  const bad = (message: string) => ({ ok: false as const, error: { kind: "output" as const, message } });
  if (list.length > maxObjects) {
    return { ok: false, error: { kind: "limit", message: `design has ${list.length} objects (max ${maxObjects})` } };
  }
  let objects: VecObject[];
  try {
    // detached plain copies: nothing the run touched is shared with the app
    objects = JSON.parse(JSON.stringify(list)) as VecObject[];
  } catch {
    return bad("the result can't be serialized (circular or invalid values)");
  }
  const photos = catalogSrcs();
  const ids = new Set<string>();
  for (let i = 0; i < objects.length; i++) {
    const o = objects[i] as unknown as Record<string, unknown>;
    if (!o || typeof o !== "object" || Array.isArray(o)) return bad(`item ${i} of the result is not a design object`);
    if (o.kind === "image" && !photos.has(o.src as string)) {
      return bad(`${label(o, i)}: images must come from the photo catalog (k.photo("key", …))`);
    }
    if (!isValidObjectList([o])) return bad(`${label(o, i)} is not a valid design object: ${hint(o)}`);
    if (ids.has(o.id as string)) return bad(`${label(o, i)} repeats id "${o.id}" (an object was added twice)`);
    ids.add(o.id as string);
  }
  for (let i = 0; i < objects.length; i++) {
    const clip = (objects[i] as { clip?: { frameId?: unknown } }).clip;
    if (clip && !ids.has(clip.frameId as string)) {
      return bad(`${label(objects[i] as unknown as Record<string, unknown>, i)} is clipped to a frame that isn't in the design`);
    }
  }
  if (!isValidObjectList(objects)) return bad("the object list breaks the document rules");
  return { ok: true, objects };
}
