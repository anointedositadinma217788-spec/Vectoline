// Asset URLs of the bundled @fontsource .woff files (latin + latin-ext) for
// Create Outlines and export font embedding. Listed per family+weight the
// text engine offers (FONTS in text.ts): a wildcard glob shipped ~40 unused
// weight files in dist. This module is itself lazy-loaded (outline.ts), so the
// eager URL map costs nothing up front; each file is fetched only when a
// text is outlined. opentype.js parses WOFF but not WOFF2.
import { remoteFontUrl } from "./fontLoader";

const files = import.meta.glob([
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-300-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-300-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-400-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-500-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-500-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-600-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-600-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-700-normal.woff",
  "/node_modules/@fontsource/space-grotesk/files/space-grotesk-latin-ext-700-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-400-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-500-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-ext-500-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-600-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-ext-600-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-700-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-ext-700-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-800-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-ext-800-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-900-normal.woff",
  "/node_modules/@fontsource/inter/files/inter-latin-ext-900-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-400-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-500-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-500-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-600-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-600-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-700-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-700-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-800-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-800-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-900-normal.woff",
  "/node_modules/@fontsource/playfair-display/files/playfair-display-latin-ext-900-normal.woff",
  "/node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-400-normal.woff",
  "/node_modules/@fontsource/bebas-neue/files/bebas-neue-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-200-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-ext-200-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-300-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-ext-300-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-400-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-500-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-ext-500-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-600-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-ext-600-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-700-normal.woff",
  "/node_modules/@fontsource/oswald/files/oswald-latin-ext-700-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-300-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-ext-300-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-400-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-700-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-ext-700-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-900-normal.woff",
  "/node_modules/@fontsource/merriweather/files/merriweather-latin-ext-900-normal.woff",
  "/node_modules/@fontsource/lobster/files/lobster-latin-400-normal.woff",
  "/node_modules/@fontsource/lobster/files/lobster-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff",
  "/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-400-normal.woff",
  "/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-500-normal.woff",
  "/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-500-normal.woff",
  "/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-700-normal.woff",
  "/node_modules/@fontsource/jetbrains-mono/files/jetbrains-mono-latin-ext-700-normal.woff",
], {
  query: "?url",
  import: "default",
  eager: true,
}) as Record<string, string>;

export async function fontUrl(file: string): Promise<string | null> {
  const key = Object.keys(files).find((k) => k.endsWith(`/${file}`));
  if (key) return files[key];
  // catalog fonts aren't bundled: same Fontsource file, from the CDN
  return remoteFontUrl(file);
}
