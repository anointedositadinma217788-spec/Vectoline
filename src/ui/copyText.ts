// Copy a string to the clipboard, with a fallback for pages where the async
// Clipboard API is unavailable: plain-http LAN testing on a phone (not a
// secure context) and older WebViews. The fallback selects the text in an
// off-screen textarea and runs the legacy copy command, which still needs a
// user gesture; callers run it from a click/tap handler.
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // blocked (permissions, insecure context): try the legacy path
  }
  if (typeof document === "undefined") return false;
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.cssText = "position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;";
  document.body.appendChild(ta);
  const active = document.activeElement as HTMLElement | null;
  try {
    ta.focus({ preventScroll: true });
    ta.select();
    ta.setSelectionRange(0, text.length);
    return document.execCommand("copy");
  } catch {
    return false;
  } finally {
    ta.remove();
    active?.focus?.({ preventScroll: true });
  }
}
