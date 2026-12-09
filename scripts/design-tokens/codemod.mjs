// Codemod design tokens : remplace les valeurs en dur (couleurs, tailles/graisses/interlettrage de
// texte, arrondis, dégradé et ombre CTA) par les tokens de src/lib/theme.ts.
// Usage : node scripts/design-tokens/codemod.mjs [--apply] [--stats=out.json] [fichiers…]
// Relançable : un fichier déjà converti ne change plus. Dry-run par défaut.
import ts from "typescript";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";
import { resolve as resolveColor, rgbToHex, EXCLUDED_FILES, PALETTE } from "./palette.mjs";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const args = process.argv.slice(2);
const APPLY = args.includes("--apply");
const statsArg = args.find((a) => a.startsWith("--stats="));
const explicit = args.filter((a) => !a.startsWith("--"));

// Garde-fou : la palette du script = CLR de theme.ts
const themeSrc = fs.readFileSync(path.join(ROOT, "src/lib/theme.ts"), "utf8");
for (const [k, v] of Object.entries(PALETTE)) {
  if (!new RegExp(`\\b${k}: "${v}"`).test(themeSrc)) throw new Error(`CLR.${k} ≠ ${v} dans theme.ts`);
}

const files = explicit.length
  ? explicit
  : execSync("find src -name '*.ts' -o -name '*.tsx'", { cwd: ROOT }).toString().split("\n").filter(Boolean);

// ── Échelles ──
const FS_MAP = { 7: "3xs", 7.5: "3xs", 8: "3xs", 8.5: "3xs", 9: "3xs", 9.5: "2xs", 10: "2xs", 10.5: "xs", 11: "xs", 11.5: "sm", 12: "sm", 12.5: "base", 13: "base", 13.5: "md", 14: "md", 14.5: "lg", 15: "lg", 15.5: "xl", 16: "xl", 16.5: "xl", 17: "2xl", 17.5: "2xl", 18: "2xl", 19: "3xl", 20: "3xl", 21: "4xl", 22: "4xl", 23: "4xl", 24: "5xl", 25: "5xl", 26: "5xl", 27: "5xl", 28: "6xl", 29: "6xl", 30: "6xl", 32: "7xl", 33: "7xl", 34: "7xl", 36: "7xl", 38: "d1", 40: "d1", 42: "d1", 44: "d2", 46: "d2", 48: "d2", 52: "d3", 54: "d3", 56: "d3", 58: "d3", 60: "d4", 64: "d4", 68: "d4", 72: "d5", 74: "d5", 76: "d5", 80: "d5", 84: "d5" };
const FW_MAP = { 400: "regular", 500: "semibold", 600: "semibold", 650: "semibold", 700: "bold", 800: "heavy", 900: "black", 950: "black", 1000: "black" };
function lsToken(raw) {
  const m = /^(-?)(\d*\.?\d+)em$/.exec(raw.trim());
  if (!m) return null;
  const v = (m[1] ? -1 : 1) * parseFloat(m[2]);
  if (v <= -0.045 || v >= 0.18 || v === 0) return null;
  if (v <= -0.025) return "tighter";
  if (v <= -0.015) return "tight";
  if (v < 0) return "snug";
  if (v <= 0.05) return "wide";
  if (v <= 0.09) return "caps";
  return "capsWide";
}
// Arrondis : on n'arrondit que vers le HAUT (un cercle reste un cercle), au-delà de 24 on ne touche pas.
function radiusToken(v) {
  if (v <= 0) return null;
  if (v <= 8) return "chip";
  if (v <= 12) return "control";
  if (v <= 16) return "block";
  if (v <= 24) return "card";
  if (v >= 90) return "pill";
  return null;
}

const NAMES = ["CLR", "FS", "FW", "LS", "RADIUS", "GRAD", "SHADOW", "alpha", "FONT", "TYPE"];
const FONT_EXACT = { "var(--font-mono), monospace": "mono", "var(--font-display)": "display" };

// ── Remplacement dans un texte de chaîne ──
const HEX_RE = /(?<![&\w])#(?:[0-9a-fA-F]{6}|(?:fff|000|111|555|aaa|666|eee|bbb|333|ccc))(?![0-9a-fA-F\w])/gi;
const RGBA_RE = /rgba?\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*(?:,\s*(\d*\.?\d+%?)\s*)?\)/g;
const GRAD_RE = /linear-gradient\(\s*180deg\s*,\s*#f04a08\s*,\s*#d44000\s*\)/gi;
const SHADOW_CTA_RE = /^0 (8|10|12|14)px (20|24|28|30)px rgba\(212, ?64, ?0, ?0?\.\d+\)$/;
const SHADOW_CTASM_RE = /^0 4px 12px rgba\(212, ?64, ?0, ?0?\.\d+\)$/;
const SHADOW_EXACT = { "0 6px 18px rgba(0,0,0,0.045)": "card", "0 42px 120px rgba(0,0,0,.34)": "modal" };

const stats = { files: 0, colors: {}, colorsLeft: {}, fs: 0, fw: 0, ls: 0, radius: 0, grad: 0, shadow: 0 };
const bump = (o, k) => (o[k] = (o[k] || 0) + 1);

// Renvoie { parts: [{text}|{expr}] } ; null si rien à faire
function transformText(text, alias) {
  const trimmed = text.trim();
  if (FONT_EXACT[text]) { stats.font = (stats.font || 0) + 1; return [{ expr: `${alias.FONT}.${FONT_EXACT[text]}` }]; }
  if (SHADOW_EXACT[trimmed]) { stats.shadow++; return [{ expr: `${alias.SHADOW}.${SHADOW_EXACT[trimmed]}` }]; }
  if (SHADOW_CTA_RE.test(trimmed)) { stats.shadow++; return [{ expr: `${alias.SHADOW}.cta` }]; }
  if (SHADOW_CTASM_RE.test(trimmed)) { stats.shadow++; return [{ expr: `${alias.SHADOW}.ctaSm` }]; }
  const hits = [];
  for (const m of text.matchAll(GRAD_RE)) hits.push({ i: m.index, len: m[0].length, expr: `${alias.GRAD}.cta`, kind: "grad" });
  const inGrad = (i) => hits.some((h) => h.kind === "grad" && i >= h.i && i < h.i + h.len);
  for (const m of text.matchAll(RGBA_RE)) {
    if (inGrad(m.index)) continue;
    const [r, g, b] = [m[1], m[2], m[3]].map(Number);
    if (r > 255 || g > 255 || b > 255) continue;
    const hex = rgbToHex(r, g, b);
    const res = resolveColor(hex);
    if (!res) { bump(stats.colorsLeft, `rgb(${r},${g},${b})`); continue; }
    bump(stats.colors, res.token);
    let a = m[4];
    if (a === undefined) hits.push({ i: m.index, len: m[0].length, expr: `${alias.CLR}.${res.token}` });
    else {
      if (a.endsWith("%")) a = String(parseFloat(a) / 100);
      if (a.startsWith(".")) a = "0" + a;
      hits.push({ i: m.index, len: m[0].length, expr: `${alias.alpha}(${alias.CLR}.${res.token}, ${a})` });
    }
  }
  for (const m of text.matchAll(HEX_RE)) {
    if (inGrad(m.index)) continue;
    const res = resolveColor(m[0]);
    if (!res) { bump(stats.colorsLeft, m[0].toLowerCase()); continue; }
    bump(stats.colors, res.token);
    hits.push({ i: m.index, len: m[0].length, expr: `${alias.CLR}.${res.token}` });
  }
  if (!hits.length) return null;
  for (const h of hits) if (h.kind === "grad") stats.grad++;
  hits.sort((x, y) => x.i - y.i);
  const parts = [];
  let pos = 0;
  for (const h of hits) {
    if (h.i < pos) continue;
    if (h.i > pos) parts.push({ text: text.slice(pos, h.i) });
    parts.push({ expr: h.expr });
    pos = h.i + h.len;
  }
  if (pos < text.length) parts.push({ text: text.slice(pos) });
  return parts;
}
const escTpl = (s) => s.replace(/`/g, "\\`").replace(/\$\{/g, "\\${");
const asTemplateBody = (parts) => parts.map((p) => (p.text !== undefined ? escTpl(p.text) : "${" + p.expr + "}")).join("");

function propName(node) {
  const n = node.name;
  if (!n) return null;
  if (ts.isIdentifier(n) || ts.isStringLiteral(n)) return n.text;
  return null;
}
function inSvgTextStyle(node) {
  for (let p = node.parent; p; p = p.parent) {
    if (ts.isJsxAttribute(p)) {
      const el = p.parent?.parent;
      const tag = el && (ts.isJsxOpeningElement(el) || ts.isJsxSelfClosingElement(el)) ? el.tagName.getText() : "";
      return ["text", "tspan", "textPath"].includes(tag);
    }
  }
  return false;
}

function transformSource(rel, src, mode) {
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, rel.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);

  // Noms déjà pris dans le fichier (hors import de theme) → alias
  const taken = new Set();
  let themeImport = null;
  sf.statements.forEach((st) => {
    if (ts.isImportDeclaration(st) && /lib\/theme["']?$/.test(st.moduleSpecifier.getText().replace(/["']/g, ""))) themeImport = st;
  });
  const visitIds = (n) => {
    if (ts.isIdentifier(n) && !(themeImport && n.pos >= themeImport.pos && n.end <= themeImport.end)) taken.add(n.text);
    n.forEachChild(visitIds);
  };
  visitIds(sf);
  const existing = new Map(); // nom importé → nom local
  if (themeImport?.importClause?.namedBindings && ts.isNamedImports(themeImport.importClause.namedBindings)) {
    for (const el of themeImport.importClause.namedBindings.elements) existing.set((el.propertyName || el.name).text, el.name.text);
  }
  const alias = {};
  for (const n of NAMES) alias[n] = existing.get(n) || (taken.has(n) ? `tk${n[0].toUpperCase()}${n.slice(1)}` : n);
  const used = new Set();
  const mark = (s) => { for (const n of NAMES) if (s.includes(alias[n] + ".") || s.includes(alias[n] + "(") || s.includes(alias[n] + "[")) used.add(n); };

  const edits = [];
  const push = (start, end, text) => { edits.push({ start, end, text }); mark(text); };

  function visitEyebrow(node) {
    if (ts.isObjectLiteralExpression(node)) {
      const props = node.properties;
      const byName = {};
      props.forEach((p) => { if (ts.isPropertyAssignment(p) && propName(p)) byName[propName(p)] = p; });
      const txt = (p) => p && p.initializer.getText(sf).replace(/\s+as const$/, "");
      const isMono = ["FONT.mono", `${alias.FONT}.mono`, '"var(--font-mono), monospace"'].includes(txt(byName.fontFamily));
      const isUpper = txt(byName.textTransform) === '"uppercase"';
      const size = txt(byName.fontSize);
      const preset = !isMono || !isUpper ? null : [`${alias.FS}.xs`, "11"].includes(size) ? "eyebrow" : [`${alias.FS}["2xs"]`, `${alias.FS}["3xs"]`, "10", "9"].includes(size) ? "eyebrowSm" : null;
      const fwOk = !byName.fontWeight || /^(FW\.(bold|heavy|black|semibold)|[5-9]00)$/.test(txt(byName.fontWeight).replace(alias.FW, "FW"));
      const lsOk = !byName.letterSpacing || /LS\.|em"$/.test(txt(byName.letterSpacing));
      if (preset && fwOk && lsOk && !props.some((p) => ts.isSpreadAssignment(p))) {
        const drop = new Set(["fontFamily", "textTransform", "fontSize", "fontWeight", "letterSpacing"].map((k) => byName[k]).filter(Boolean));
        const spread = `...${alias.TYPE}.${preset}`;
        props.forEach((p, i) => {
          if (!drop.has(p)) return;
          if (i === 0) push(p.getStart(sf), p.end, spread);
          else push(props[i - 1].end, p.end, "");
        });
        if (!drop.has(props[0])) push(props[0].getStart(sf), props[0].getStart(sf), spread + ", ");
        stats.eyebrow = (stats.eyebrow || 0) + 1;
      }
    }
    node.forEachChild(visitEyebrow);
  }

  function visit(node) {
    // Propriétés de style typographiques et arrondis
    if (ts.isPropertyAssignment(node)) {
      const name = propName(node);
      const init = node.initializer;
      const numericLeaves = (e) => (ts.isNumericLiteral(e) ? [e] : ts.isConditionalExpression(e) ? [...numericLeaves(e.whenTrue), ...numericLeaves(e.whenFalse)] : ts.isParenthesizedExpression(e) ? numericLeaves(e.expression) : []);
      if (name === "fontSize" && !inSvgTextStyle(node)) {
        for (const lit of numericLeaves(init)) {
          const t = FS_MAP[Number(lit.text)];
          if (t) { push(lit.getStart(sf), lit.end, /^[a-z][a-z0-9]*$/.test(t) ? `${alias.FS}.${t}` : `${alias.FS}["${t}"]`); stats.fs++; }
        }
        return;
      }
      if (name === "fontWeight") {
        const leaves = ts.isStringLiteral(init) && /^\d+$/.test(init.text) ? [init] : numericLeaves(init);
        for (const lit of leaves) {
          const t = FW_MAP[Number(lit.text)];
          if (t) { push(lit.getStart(sf), lit.end, `${alias.FW}.${t}`); stats.fw++; }
        }
        return;
      }
      if (name === "letterSpacing" && ts.isStringLiteral(init)) {
        const t = lsToken(init.text);
        if (t) { push(init.getStart(sf), init.end, `${alias.LS}.${t}`); stats.ls++; }
        return;
      }
      if (name && /^border(Top|Bottom)?(Left|Right)?Radius$|^border(Start|End)(Start|End)Radius$/.test(name)) {
        for (const lit of numericLeaves(init)) {
          const t = radiusToken(Number(lit.text));
          if (t) { push(lit.getStart(sf), lit.end, `${alias.RADIUS}.${t}`); stats.radius++; }
        }
        return;
      }
    }

    // Chaînes
    if (ts.isStringLiteral(node)) {
      const p = node.parent;
      const skip = ts.isImportDeclaration(p) || ts.isExportDeclaration(p) || ts.isLiteralTypeNode(p) || ts.isExternalModuleReference(p) ||
        ((ts.isPropertyAssignment(p) || ts.isPropertySignature(p) || ts.isMethodDeclaration(p)) && p.name === node) ||
        (ts.isExpressionStatement(p) && /^["']use (client|server)["']$/.test(node.getText(sf)));
      if (!skip) {
        const raw = node.getText(sf).slice(1, -1);
        const parts = transformText(raw, alias);
        if (parts) {
          const inJsxAttr = ts.isJsxAttribute(p);
          let out = parts.length === 1 && parts[0].expr ? parts[0].expr : "`" + asTemplateBody(parts) + "`";
          if (inJsxAttr) out = "{" + out + "}";
          push(node.getStart(sf), node.end, out);
        }
      }
      return;
    }
    if (ts.isNoSubstitutionTemplateLiteral(node)) {
      if (ts.isTaggedTemplateExpression(node.parent) || ts.isLiteralTypeNode(node.parent)) return;
      const s = node.getStart(sf);
      const raw = src.slice(s + 1, node.end - 1);
      const parts = transformText(raw, alias);
      if (parts) push(s + 1, node.end - 1, asTemplateBody(parts));
      return;
    }
    if (ts.isTemplateExpression(node)) {
      if (ts.isTaggedTemplateExpression(node.parent)) return;
      const segs = [node.head, ...node.templateSpans.map((sp) => sp.literal)];
      for (const seg of segs) {
        const s = seg.getStart(sf);
        const startOff = 1; // ` ou }
        const endOff = ts.isTemplateTail(seg) ? 1 : 2; // ` ou ${
        const raw = src.slice(s + startOff, seg.end - endOff);
        const parts = transformText(raw, alias);
        if (parts) push(s + startOff, seg.end - endOff, asTemplateBody(parts));
      }
      node.templateSpans.forEach((sp) => visit(sp.expression));
      return;
    }
    node.forEachChild(visit);
  }
  if (mode === "eyebrow") visitEyebrow(sf); else visit(sf);
  if (!edits.length) return src;

  // Import
  const needed = NAMES.filter((n) => used.has(n) && !existing.has(n));
  if (needed.length) {
    const spec = needed.map((n) => (alias[n] === n ? n : `${n} as ${alias[n]}`)).join(", ");
    if (themeImport?.importClause?.namedBindings && ts.isNamedImports(themeImport.importClause.namedBindings)) {
      const nb = themeImport.importClause.namedBindings;
      const lastEl = nb.elements[nb.elements.length - 1];
      edits.push({ start: lastEl.end, end: lastEl.end, text: `, ${spec}` });
    } else {
      const imports = sf.statements.filter((s) => ts.isImportDeclaration(s));
      const directives = sf.statements.filter((s, i) => ts.isExpressionStatement(s) && ts.isStringLiteral(s.expression) && sf.statements.slice(0, i).every((x) => ts.isExpressionStatement(x) && ts.isStringLiteral(x.expression)));
      const anchor = imports.length ? imports[imports.length - 1].end : directives.length ? directives[directives.length - 1].end : 0;
      const line = `import { ${spec} } from "@/lib/theme";`;
      edits.push({ start: anchor, end: anchor, text: anchor ? `\n${line}` : `${line}\n` });
    }
  }

  edits.sort((a, b) => b.start - a.start);
  let out = src;
  let lastStart = Infinity;
  for (const e of edits) {
    if (e.end > lastStart) throw new Error(`Chevauchement dans ${rel} à ${e.start}`);
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
    lastStart = e.start;
  }
  return out;
}

function processFile(rel) {
  if (EXCLUDED_FILES.includes(rel)) return;
  const abs = path.join(ROOT, rel);
  const src = fs.readFileSync(abs, "utf8");
  const out = transformSource(rel, transformSource(rel, src, "tokens"), "eyebrow");
  if (out === src) return;
  stats.files++;
  if (APPLY) fs.writeFileSync(abs, out);
}

for (const f of files) processFile(f);
const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
console.log(`${APPLY ? "Appliqué" : "Dry-run"} : ${stats.files} fichiers modifiés`);
console.log(`couleurs → tokens ${sum(stats.colors)}, laissées ${sum(stats.colorsLeft)} ; fontSize ${stats.fs} ; fontWeight ${stats.fw} ; letterSpacing ${stats.ls} ; arrondis ${stats.radius} ; dégradé CTA ${stats.grad} ; ombres ${stats.shadow} ; polices ${stats.font || 0} ; sur-titres ${stats.eyebrow || 0}`);
if (statsArg) fs.writeFileSync(statsArg.split("=")[1], JSON.stringify(stats, null, 2));
