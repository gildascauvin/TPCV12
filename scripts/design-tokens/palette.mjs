// Palette cible + outils de distance (OKLab). Source de vérité pour le codemod et l'inventaire.
// Les valeurs doivent rester identiques à CLR dans src/lib/theme.ts (vérifié par le codemod).

export const PALETTE = {
  // Neutres clairs
  page: "#f1f0ee",
  surfaceAlt: "#f7f6f4",
  line: "#e8e4df",
  lineStrong: "#d9d6d1",
  faint: "#c7ccd1",
  subtle: "#a9aeb3",
  muted: "#8a8f94",
  text2: "#62686e",
  graphite: "#3a3f44",
  slate: "#2c3236",
  ink: "#171b1f",
  night: "#070a0d",
  // Marque
  accent: "#d44000",
  accentStrong: "#f04a08",
  accentBright: "#ff6a2b",
  accentLight: "#ff8a55",
  accentPale: "#ffb08a",
  accentTint: "#fff3ee",
  accentDeep: "#a83300",
  // Statuts
  success: "#2f9e44",
  successDeep: "#2a8045",
  successLight: "#7fdb8f",
  successPale: "#bfeec8",
  successTint: "#edf9f0",
  warn: "#f28a00",
  warnDeep: "#b96500",
  warnLight: "#ffc861",
  warnPale: "#ffe0a0",
  warnTint: "#fff7e6",
  danger: "#c81e1e",
  alert: "#d10000",
  dangerLight: "#ff6b6b",
  dangerPale: "#ffb5a7",
  dangerTint: "#fef2f2",
  info: "#6da7ec",
  infoLight: "#9fd0ff",
  infoDeep: "#2368bc",
  infoTint: "#eef4fc",
  violet: "#a855f7",
  violetLight: "#c79bf7",
};

// Rattachements forcés (au-delà du seuil automatique), décidés à la main.
export const FORCE = {
  "#b42318": "danger",
  "#1f2428": "ink",
  "#7b7f82": "muted",
  "#e44700": "accentStrong",
  "#9a9ea1": "muted",
  "#9a9ea3": "muted",
  "#555555": "text2",
  "#555b60": "text2",
  "#4a5057": "graphite",
  "#4a4f55": "graphite",
  "#111111": "ink",
  "#282828": "slate",
  "#dc2626": "danger",
  "#a8500f": "accentDeep",
  "#8a2d00": "accentDeep",
  "#8a2c00": "accentDeep",
  "#ffc8a8": "accentPale",
  "#a0a0a0": "subtle",
  "#bbbbbb": "subtle",
  "#8fbdf0": "infoLight",
  "#8cc4f5": "infoLight",
  "#9cc3f2": "infoLight",
};

// Jamais remplacées : logos tiers (Google, WhatsApp, Android), noir/blanc purs.
export const NEVER = new Set(["#4285f4", "#34a853", "#fbbc05", "#ea4335", "#25d366", "#3ddc84", "#ffffff", "#000000", "#00f076", "#00d7fe"]);

// Fichiers de palettes de données (anneaux, zones, signatures) : on n'y touche pas.
export const EXCLUDED_FILES = ["src/lib/ringColors.ts", "src/lib/physioColors.ts", "src/lib/theme.ts"];

export const THRESHOLD = 0.035; // distance OKLab ; ~0.02 = à peine perceptible côte à côte

const s2l = (c) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export function norm(hex) {
  let h = hex.toLowerCase();
  if (h.length === 4) h = "#" + h[1] + h[1] + h[2] + h[2] + h[3] + h[3];
  return h;
}
export function lab(hex) {
  const h = norm(hex);
  const r = s2l(parseInt(h.slice(1, 3), 16)), g = s2l(parseInt(h.slice(3, 5), 16)), b = s2l(parseInt(h.slice(5, 7), 16));
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
export const chroma = (h) => { const L = lab(h); return Math.hypot(L[1], L[2]); };
export const dist = (a, b) => { const A = lab(a), B = lab(b); return Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]); };

const BY_HEX = Object.fromEntries(Object.entries(PALETTE).map(([k, v]) => [v, k]));

// → { token, d } ou null
export function resolve(hex) {
  const h = norm(hex);
  if (NEVER.has(h)) return null;
  if (BY_HEX[h]) return { token: BY_HEX[h], d: 0 };
  if (FORCE[h]) return { token: FORCE[h], d: dist(h, PALETTE[FORCE[h]]) };
  let best = null;
  const cs = chroma(h);
  for (const [k, v] of Object.entries(PALETTE)) {
    if (Math.abs(cs - chroma(v)) > 0.015) continue;
    const d = dist(h, v);
    if (!best || d < best.d) best = { token: k, d };
  }
  return best && best.d <= THRESHOLD ? best : null;
}

export const rgbToHex = (r, g, b) => "#" + [r, g, b].map((x) => Number(x).toString(16).padStart(2, "0")).join("");
