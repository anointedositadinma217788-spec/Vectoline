// Template corpus builder (Jimoo 3, tasks/plan-2026-11-05-jimoo-3.md §6).
// Every template in TEMPLATES becomes a standalone design PROGRAM — the same
// contract Jimoo writes in: `function build(w, h) { … return k.build(); }`
// plus every local helper function/const it transitively uses (same file or
// imported from another template file), TS types stripped, kit imports
// replaced by the sandbox globals. Output: server/design/templates.corpus.json
// ([{ id, name, category, presetId, tags, source }], TEMPLATES order) — read
// by the server's example retrieval (server/design/retrieve.js) and the bench;
// never bundled into the app. bench/check-program.ts runs every entry in the
// sandbox against the direct build and checks this file is fresh.
//   npm run build:corpus
import ts from "typescript";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const TPL_DIR = join(ROOT, "src", "canvas", "templates");
export const CORPUS_PATH = join(ROOT, "server", "design", "templates.corpus.json");

/** what a program may use without defining it (src/ai/program/host.ts) */
const GLOBALS = new Set([
  "kit", "linear", "radial", "shade", "softShadow", "photo", "archD", "scalePath", "uid",
  "PALETTES", "PAIRS", "SCRIPTS", "PHOTOS", "ICONS",
]);

const norm = (p) => resolve(p).replace(/\\/g, "/").toLowerCase();
const rel = (p) => relative(ROOT, p).replace(/\\/g, "/");

/** literal value of a metadata initializer (strings / string arrays) */
function literal(node) {
  while (ts.isAsExpression(node) || ts.isSatisfiesExpression(node) || ts.isParenthesizedExpression(node)) node = node.expression;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isArrayLiteralExpression(node)) return node.elements.map(literal);
  throw new Error(`corpus: non-literal template metadata: ${node.getText()}`);
}

function propsOf(obj) {
  const out = new Map();
  for (const p of obj.properties) {
    if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) out.set(p.name.text, p.initializer);
  }
  return out;
}

/** the top-level statement that contains `node` */
function topStatement(node) {
  let n = node;
  while (n.parent && !ts.isSourceFile(n.parent)) n = n.parent;
  return n;
}

function inTypeContext(node) {
  for (let p = node.parent; p && !ts.isSourceFile(p); p = p.parent) {
    if (ts.isTypeNode(p)) return true;
    if (ts.isStatement(p) || ts.isFunctionLike(p) && !ts.isFunctionTypeNode(p)) return false;
  }
  return false;
}

const isTypeOnly = (s) => ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s);

/** The TS printer indents 4 spaces; the templates (and Jimoo's examples) use
 *  2. Lines that start inside a multi-line template literal keep their text. */
function reindent(js) {
  const sf = ts.createSourceFile("out.js", js, ts.ScriptTarget.ES2022, true);
  const keep = [];
  const visit = (n) => {
    if ((ts.isNoSubstitutionTemplateLiteral(n) || ts.isTemplateExpression(n)) && n.getText(sf).includes("\n")) keep.push([n.getStart(sf), n.end]);
    ts.forEachChild(n, visit);
  };
  visit(sf);
  let pos = 0;
  return js.split("\n").map((line) => {
    const at = pos;
    pos += line.length + 1;
    if (keep.some(([a, b]) => at > a && at < b)) return line;
    return line.replace(/^ +/, (s) => " ".repeat(Math.floor(s.length / 2)));
  }).join("\n");
}

export function buildCorpus() {
  const program = ts.createProgram([join(TPL_DIR, "index.ts")], {
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    allowImportingTsExtensions: true,
    noEmit: true,
    skipLibCheck: true,
    jsx: ts.JsxEmit.ReactJSX,
  });
  const checker = program.getTypeChecker();
  const indexSf = program.getSourceFile(join(TPL_DIR, "index.ts"));
  if (!indexSf) throw new Error("corpus: src/canvas/templates/index.ts not found");
  const tplFiles = new Set();

  const resolveSym = (sym) => (sym && sym.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(sym) : sym);
  const declOf = (id) => {
    const sym = resolveSym(checker.getSymbolAtLocation(id));
    const d = sym?.valueDeclaration ?? sym?.declarations?.[0];
    if (!d) throw new Error(`corpus: can't resolve ${id.getText()} in ${rel(id.getSourceFile().fileName)}`);
    return d;
  };

  // ---- TEMPLATES = [...CLASSIC, ...SOCIAL.map((t) => ({ ...t, category: "Social" })), …]
  const entries = [];
  const tplDecl = indexSf.statements.find((s) => ts.isVariableStatement(s) && s.declarationList.declarations.some((d) => d.name.getText() === "TEMPLATES"));
  if (!tplDecl) throw new Error("corpus: TEMPLATES not found in templates/index.ts");
  const arr = tplDecl.declarationList.declarations.find((d) => d.name.getText() === "TEMPLATES").initializer;
  for (const el of arr.elements) {
    if (!ts.isSpreadElement(el)) throw new Error(`corpus: unexpected TEMPLATES element ${el.getText()}`);
    let listId = el.expression, category = null;
    if (ts.isCallExpression(el.expression)) {
      const callee = el.expression.expression;
      listId = callee.expression;
      const fn = el.expression.arguments[0];
      let body = fn.body;
      while (ts.isParenthesizedExpression(body)) body = body.expression;
      category = literal(propsOf(body).get("category"));
    }
    const listDecl = declOf(listId);
    const sf = listDecl.getSourceFile();
    tplFiles.add(norm(sf.fileName));
    let init = listDecl.initializer;
    while (ts.isAsExpression(init) || ts.isSatisfiesExpression(init)) init = init.expression;
    for (const item of init.elements) {
      const p = propsOf(item);
      const buildId = p.get("build");
      if (!buildId || !ts.isIdentifier(buildId)) throw new Error(`corpus: template without a named build function in ${rel(sf.fileName)}`);
      entries.push({
        id: literal(p.get("id")),
        name: literal(p.get("name")),
        category: category ?? (p.has("category") ? literal(p.get("category")) : "Classic"),
        presetId: literal(p.get("presetId")),
        tags: p.has("tags") ? literal(p.get("tags")) : [],
        buildDecl: declOf(buildId),
      });
    }
  }

  // ---- dependency closure over top-level statements
  const depCache = new Map();
  function depsOf(stmt) {
    if (depCache.has(stmt)) return depCache.get(stmt);
    const deps = new Set();
    const visit = (node) => {
      if (ts.isIdentifier(node) && !inTypeContext(node)) {
        const parent = node.parent;
        let sym = ts.isShorthandPropertyAssignment(parent) && parent.name === node
          ? checker.getShorthandAssignmentValueSymbol(parent)
          : checker.getSymbolAtLocation(node);
        const imported = !!(sym && sym.flags & ts.SymbolFlags.Alias);
        sym = resolveSym(sym);
        const d = sym?.valueDeclaration ?? sym?.declarations?.[0];
        if (d && sym.flags & ts.SymbolFlags.Value) {
          const top = topStatement(d);
          const file = norm(d.getSourceFile().fileName);
          if (tplFiles.has(file) && ts.isSourceFile(top.parent)) {
            if (top !== stmt && !ts.isImportDeclaration(top) && !isTypeOnly(top)) deps.add(top);
          } else if (imported && !GLOBALS.has(node.text)) {
            throw new Error(`corpus: ${rel(stmt.getSourceFile().fileName)} uses "${node.text}" from ${rel(d.getSourceFile().fileName)}, which programs can't access (add it to the sandbox globals)`);
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(stmt);
    depCache.set(stmt, deps);
    return deps;
  }

  const declaredNames = (stmt) => {
    if (ts.isFunctionDeclaration(stmt)) return [stmt.name.text];
    if (ts.isVariableStatement(stmt)) {
      const names = [];
      const collect = (n) => {
        if (ts.isIdentifier(n)) names.push(n.text);
        else n.elements?.forEach((e) => !ts.isOmittedExpression(e) && collect(e.name));
      };
      stmt.declarationList.declarations.forEach((d) => collect(d.name));
      return names;
    }
    return [];
  };

  /** statement source with `export` dropped and (for the entry) renamed to build */
  function emitTs(stmt, renameTo) {
    const sf = stmt.getSourceFile();
    // leading comments: only the block touching the statement (a section
    // divider separated by a blank line belongs to the file, not the helper)
    const lead = sf.text.slice(stmt.pos, stmt.getStart(sf));
    const gap = lead.search(/\n[ \t]*\n(?![\s\S]*\n[ \t]*\n)/);
    const start = gap < 0 ? stmt.pos : stmt.pos + gap + 1, edits = [];
    for (const m of ts.getModifiers(stmt) ?? []) {
      if (m.kind === ts.SyntaxKind.ExportKeyword) edits.push([m.getStart(sf), m.end + 1, ""]);
    }
    if (renameTo) edits.push([stmt.name.getStart(sf), stmt.name.end, renameTo]);
    let text = sf.text.slice(start, stmt.end);
    for (const [a, b, s] of edits.sort((x, y) => y[0] - x[0])) text = text.slice(0, a - start) + s + text.slice(b - start);
    return text.replace(/^\s*\n/, "").replace(/^[ \t]+(?=\/[/*])/, "");
  }

  const out = [];
  for (const e of entries) {
    const entryStmt = topStatement(e.buildDecl);
    if (!ts.isFunctionDeclaration(entryStmt)) throw new Error(`corpus: ${e.id}: build must be a function declaration`);
    const seen = new Set([entryStmt]);
    const queue = [entryStmt];
    while (queue.length) {
      for (const d of depsOf(queue.shift())) {
        if (!seen.has(d)) {
          seen.add(d);
          queue.push(d);
        }
      }
    }
    const ownFile = entryStmt.getSourceFile().fileName;
    const ordered = [...seen].sort((a, b) => {
      const fa = a.getSourceFile().fileName, fb = b.getSourceFile().fileName;
      if (fa !== fb) return fa === ownFile ? 1 : fb === ownFile ? -1 : fa.localeCompare(fb);
      return a.pos - b.pos;
    });
    const names = new Map();
    for (const s of ordered) {
      for (const n of s === entryStmt ? ["build"] : declaredNames(s)) {
        if (names.has(n)) throw new Error(`corpus: ${e.id}: two helpers named "${n}" (${rel(names.get(n))}, ${rel(s.getSourceFile().fileName)})`);
        names.set(n, s.getSourceFile().fileName);
      }
    }
    const orig = entryStmt.name.text;
    const usedElsewhere = ordered.some((s) => s !== entryStmt && depsOf(s).has(entryStmt));
    let tsSource = ordered.map((s) => emitTs(s, s === entryStmt ? "build" : null)).join("\n\n");
    if (usedElsewhere && orig !== "build") tsSource += `\n\nconst ${orig} = build;`;
    const js = ts.transpileModule(tsSource, {
      fileName: "program.ts",
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, removeComments: false, isolatedModules: true },
    }).outputText;
    const source = reindent(js.replace(/^"use strict";\s*/, "").replace(/^export \{\};\s*$/m, "")).replace(/\n{3,}/g, "\n\n").trim() + "\n";
    out.push({ id: e.id, name: e.name, category: e.category, presetId: e.presetId, tags: e.tags, source });
  }
  return out;
}

/** the exact file text (the freshness check compares it byte for byte) */
export const corpusText = (corpus) => JSON.stringify(corpus, null, 1) + "\n";

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const corpus = buildCorpus();
  const text = corpusText(corpus);
  let prev = "";
  try {
    prev = readFileSync(CORPUS_PATH, "utf8");
  } catch {
    // first build
  }
  writeFileSync(CORPUS_PATH, text);
  const kb = Math.round(Buffer.byteLength(text) / 1024);
  console.log(`${corpus.length} templates → ${rel(CORPUS_PATH)} (${kb} KB)${prev === text ? ", unchanged" : ""}`);
}
