// Request trust: the backend holds API keys, so a page on another site (CSRF)
// or a DNS-rebinding hostname must never drive or read it. By default only
// loopback Host/Origin headers pass (the Vite proxy forwards the browser's own
// localhost headers). `JIMOO_LAN=1` (run.bat lan) also admits private-network
// addresses so a phone on the same Wi-Fi can use the dev server; public hosts
// stay rejected even then.

const LOOPBACK = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

export function hostnameOf(v) {
  try {
    return new URL(v.includes("://") ? v : `http://${v}`).hostname.toLowerCase();
  } catch {
    return null;
  }
}

/** RFC 1918 / link-local IPv4, ULA/link-local IPv6 and mDNS `.local` names. */
export function isPrivateHost(name) {
  if (!name) return false;
  if (name.endsWith(".local")) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(name);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 169 && b === 254) return true;
    return false;
  }
  const v6 = name.replace(/^\[|\]$/g, "");
  return /^(fc|fd)[0-9a-f]{2}:/i.test(v6) || /^fe[89ab][0-9a-f]:/i.test(v6);
}

export function lanEnabled(env = process.env) {
  return env.JIMOO_LAN === "1" || env.JIMOO_LAN === "true";
}

export function trustedHost(name, lan) {
  return LOOPBACK.has(name) || (lan && isPrivateHost(name));
}

export function trustedRequest(req, lan = lanEnabled()) {
  const host = req.headers.host;
  if (typeof host !== "string" || !trustedHost(hostnameOf(host), lan)) return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true; // same-origin GETs, curl, bench scripts
  return typeof origin === "string" && origin !== "null" && trustedHost(hostnameOf(origin), lan);
}
