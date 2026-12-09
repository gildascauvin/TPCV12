// Adopte buttonStyle() sur les boutons principaux simples : <button>/<a>/<Link> dont le style a
// background: GRAD.cta (non conditionnel). Garde l'élément, ses handlers et ses props de mise en page ;
// remplace l'habillage (taille, police, couleurs, bordure, ombre, arrondi). Dry-run par défaut.
import ts from "typescript";
import fs from "fs";
import path from "path";
import { execSync } from "child_process";

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../..");
const APPLY = process.argv.includes("--apply");
const files = execSync("grep -rl 'GRAD.cta' src --include=*.tsx", { cwd: ROOT }).toString().split("\n").filter(Boolean);
const DROP = new Set(["background", "color", "border", "borderRadius", "fontSize", "fontWeight", "boxShadow", "cursor", "height", "padding", "paddingLeft", "paddingRight", "paddingTop", "paddingBottom", "paddingInline", "paddingBlock", "fontFamily", "display", "alignItems", "justifyContent", "textAlign", "textDecoration", "whiteSpace", "lineHeight"]);
const IMPORT = 'import { buttonStyle } from "@/components/ui/Button";';
let total = 0, skipped = [];

for (const rel of files) {
  const abs = path.join(ROOT, rel);
  const src = fs.readFileSync(abs, "utf8");
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits = [];
  const visit = (node) => {
    if (ts.isJsxAttribute(node) && node.name.getText(sf) === "style" && node.initializer && ts.isJsxExpression(node.initializer) && node.initializer.expression && ts.isObjectLiteralExpression(node.initializer.expression)) {
      const el = node.parent.parent;
      const tag = el.tagName.getText(sf);
      const obj = node.initializer.expression;
      const by = {};
      obj.properties.forEach((p) => { if (ts.isPropertyAssignment(p)) by[p.name.getText(sf)] = p.initializer.getText(sf); });
      const line = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
      if (["button", "a", "Link"].includes(tag) && by.background === "GRAD.cta" && by.color === '"#fff"') {
        const h = by.height ? Number(by.height) : NaN;
        const why = obj.properties.some((p) => !ts.isPropertyAssignment(p)) ? "spread" : by.borderRadius === "RADIUS.pill" ? "pilule" : h < 30 ? "trop petit" : by.position === '"absolute"' ? "positionné" : null;
        if (why) { skipped.push(`${rel}:${line} (${why})`); }
        else {
          const fs_ = by.fontSize || "";
          const size = !isNaN(h) ? (h <= 40 ? "sm" : h >= 50 ? "lg" : "md") : /FS\.(xs|sm)|2xs/.test(fs_) ? "sm" : /FS\.(lg|xl)/.test(fs_) ? "lg" : "md";
          const full = by.width === '"100%"';
          const kept = obj.properties.filter((p) => !DROP.has(p.name.getText(sf)) && !(full && p.name.getText(sf) === "width")).map((p) => p.getText(sf));
          const head = `...buttonStyle("primary", "${size}"${full ? ", { full: true }" : ""})`;
          edits.push({ start: obj.getStart(sf), end: obj.end, text: `{ ${[head, ...kept].join(", ")} }` });
          total++;
        }
      }
    }
    node.forEachChild(visit);
  };
  visit(sf);
  if (!edits.length) continue;
  let out = src;
  for (const e of edits.sort((a, b) => b.start - a.start)) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  if (!out.includes(IMPORT)) {
    const imports = sf.statements.filter((s) => ts.isImportDeclaration(s));
    const at = imports[imports.length - 1].end;
    out = out.slice(0, at) + "\n" + IMPORT + out.slice(at);
  }
  if (APPLY) fs.writeFileSync(abs, out);
}
console.log(`${APPLY ? "Appliqué" : "Dry-run"} : ${total} boutons convertis`);
console.log(`laissés à la main (${skipped.length}) :\n  ` + skipped.join("\n  "));
