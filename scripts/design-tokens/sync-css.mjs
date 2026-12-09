// Régénère les variables --c-* de src/app/globals.css depuis la palette (miroir de CLR).
import fs from "fs";
import { PALETTE } from "./palette.mjs";
const p = new URL("../../src/app/globals.css", import.meta.url);
const kebab = (k) => k.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase());
const vars = Object.entries(PALETTE).map(([k, v]) => `  --c-${kebab(k)}: ${v};`).join("\n");
const s = fs.readFileSync(p, "utf8");
const out = s.replace(/(  --c-[a-z0-9-]+: #[0-9a-f]{6};\n)+/, vars + "\n");
if (out === s) console.log("globals.css déjà à jour"); else { fs.writeFileSync(p, out); console.log("globals.css mis à jour"); }
