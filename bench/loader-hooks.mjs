const SHIM = "bench-shim:polygon-clipping";
export async function resolve(specifier, context, next) {
  if (specifier === "polygon-clipping" && !context.parentURL?.startsWith(SHIM)) return { url: SHIM, shortCircuit: true };
  try {
    return await next(specifier, context);
  } catch (err) {
    if ((specifier.startsWith("./") || specifier.startsWith("../")) && !/\.[a-z]+$/i.test(specifier)) {
      return next(specifier + ".ts", context);
    }
    throw err;
  }
}
export async function load(url, context, next) {
  if (url === SHIM) {
    return {
      format: "module",
      shortCircuit: true,
      source: `import { createRequire } from "node:module"; const pc = createRequire(${JSON.stringify(process.cwd() + "/package.json")})("polygon-clipping"); export const { union, intersection, difference, xor } = pc.default ?? pc; export default pc;`,
    };
  }
  return next(url, context);
}
