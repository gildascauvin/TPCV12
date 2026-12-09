import type { CSSProperties } from "react";

/* Fond des cartes/surfaces "thème dark" de l'app — glow cyan scientifique (2026-09-25, retour de
   Gildas, POC `~/Downloads/app-screen-bg-proposals-v2.html`, variante "2 · Glow scientifique cyan
   fort"). Remplace les différents dégradés neutres ad hoc utilisés jusqu'ici (`#141414`,
   `linear-gradient(145deg,#1a1a1a,#282828)`, `#050505→#171717→#101010`...) par une seule source de
   vérité, réutilisée partout où une surface "dark theme" neutre (pas teintée par une sévérité —
   voir AlertBox.tsx DARK_COLOR_PALETTE, qui reste séparée) est affichée : top nav (CalendarHeader),
   Coach Control (CoachCard), cartes dark de /conseils et Charge/Récup côté coach. Valeur EXACTE
   fournie par Gildas, jamais une approximation. */
export const DARK_CARD_BG =
  "radial-gradient(ellipse 105% 65% at 50% -10%, rgba(56,189,248,0.32) 0%, rgba(125,211,252,0.12) 40%, transparent 65%), " +
  "radial-gradient(ellipse 55% 35% at 15% 25%, rgba(14,165,233,0.1) 0%, transparent 55%), " +
  "#070a0d";

/* Échelle d'arrondis (2026-10-02) : 5 valeurs seulement, appliquées à toute l'app. Règle : deux
   éléments posés côte à côte ou l'un sur l'autre prennent le même rayon (ex. « + Ajouter une séance »
   = rayon de la carte séance juste au-dessus ; barre « En cours » = pilule comme la navigation).
   Les cercles gardent "50%". Ne pas réintroduire d'autres valeurs. */
export const RADIUS = {
  pill: 999, // navigation, barre « En cours », badges, puces, onglets
  card: 24,  // grandes cartes, carte décision, tiroirs, modales
  block: 16, // blocs dans une carte, boutons pleine largeur, bandeaux
  control: 12, // boutons compacts, champs, petites tuiles
  chip: 8,   // valeurs dans une ligne d'exercice, mini-éléments
} as const;

/* ───────────── Design tokens (2026-12-08) ─────────────
   Source unique des couleurs, tailles de texte, graisses, interlettrages, dégradés et ombres.
   Doc et inventaire : docs/design-system.md (skill `design-system`). Ne pas écrire de valeur en
   dur dans un composant : importer d'ici. Blanc/noir purs (#fff, #000, rgba(255,255,255,x),
   rgba(0,0,0,x)) et palettes de données (ringColors, physioColors) restent hors tokens. */

const CLR_VALUES = {
  // Neutres clairs → foncés
  page: "#f1f0ee",        // fond de page
  surfaceAlt: "#f7f6f4",  // bloc dans une carte blanche, champ
  line: "#e8e4df",        // bordure, séparateur
  lineStrong: "#d9d6d1",  // bordure appuyée, piste de jauge
  faint: "#c7ccd1",       // désactivé, placeholder
  subtle: "#a9aeb3",      // texte tertiaire, icône inactive
  muted: "#8a8f94",       // texte secondaire, légende
  text2: "#62686e",       // texte de paragraphe atténué
  graphite: "#3a3f44",    // texte fort secondaire, surfaces sombres claires
  slate: "#2c3236",       // surface sombre surélevée
  ink: "#171b1f",         // texte principal, surface sombre
  night: "#070a0d",       // fond sombre de l'app
  // Marque
  accent: "#d44000",
  accentStrong: "#f04a08", // haut du dégradé CTA, accent vif sur clair
  accentBright: "#ff6a2b", // accent sur fond sombre
  accentLight: "#ff8a55",  // texte accent sur fond sombre
  accentPale: "#ffb08a",
  accentTint: "#fff3ee",   // fond teinté accent sur clair
  accentDeep: "#a83300",   // texte accent sur fond teinté
  // Statuts (jamais seuls : toujours doublés d'un mot ou d'une icône)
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
  alert: "#d10000",        // sévérité « alerte » : sert aussi d'identifiant (decisionCard, metricCards), ne pas fusionner
  dangerLight: "#ff6b6b",
  dangerPale: "#ffb5a7",
  dangerTint: "#fef2f2",
  info: "#6da7ec",
  infoLight: "#9fd0ff",
  infoDeep: "#2368bc",
  infoTint: "#eef4fc",
  violet: "#a855f7",
  violetLight: "#c79bf7",
} as const;

export type ColorToken = keyof typeof CLR_VALUES;
export const CLR: { readonly [K in ColorToken]: string } = CLR_VALUES;

/** Couleur d'un token avec opacité : alpha(CLR.accent, .1) → "rgba(212,64,0,0.1)". */
export function alpha(hex: string, a: number): string {
  const h = hex.replace("#", "");
  return `rgba(${parseInt(h.slice(0, 2), 16)},${parseInt(h.slice(2, 4), 16)},${parseInt(h.slice(4, 6), 16)},${a})`;
}

/* Échelle de texte (px). Corps dense au pixel près (9→16), puis titres, puis grands chiffres. */
const FS_VALUES = {
  "3xs": 9,   // axes, micro-mentions
  "2xs": 10,  // sur-titres en capitales, badges
  xs: 11,     // légendes, métadonnées
  sm: 12,     // texte secondaire
  base: 13,   // texte courant des cartes
  md: 14,     // texte courant, boutons compacts
  lg: 15,     // boutons, champs
  xl: 16,     // titres de ligne, gros boutons
  "2xl": 18,  // titres de carte
  "3xl": 20,
  "4xl": 22,  // titres d'écran
  "5xl": 26,
  "6xl": 30,
  "7xl": 34,  // titres héro
  d1: 40,     // grands chiffres
  d2: 48,
  d3: 56,
  d4: 64,
  d5: 80,
} as const;
export const FS: { readonly [K in keyof typeof FS_VALUES]: number } = FS_VALUES;

const FW_VALUES = {
  regular: 400,
  semibold: 600,
  bold: 700,    // défaut des textes d'interface
  heavy: 800,   // titres, valeurs
  black: 900,   // grands chiffres, titres héro
} as const;
export const FW: { readonly [K in keyof typeof FW_VALUES]: number } = FW_VALUES;

/* Interlettrage : négatif pour les titres, positif pour les capitales. */
const LS_VALUES = {
  tighter: "-0.03em",
  tight: "-0.02em",
  snug: "-0.01em",
  wide: "0.04em",
  caps: "0.08em",
  capsWide: "0.12em",
} as const;
export const LS: { readonly [K in keyof typeof LS_VALUES]: string } = LS_VALUES;

const GRAD_VALUES = {
  cta: "linear-gradient(180deg,#f04a08,#d44000)", // bouton principal
} as const;
export const GRAD: { readonly [K in keyof typeof GRAD_VALUES]: string } = GRAD_VALUES;

const SHADOW_VALUES = {
  card: "0 6px 18px rgba(0,0,0,0.045)",
  ctaSm: "0 4px 12px rgba(212,64,0,.2)",
  cta: "0 10px 24px rgba(212,64,0,.24)",
  modal: "0 42px 120px rgba(0,0,0,.34)",
} as const;
export const SHADOW: { readonly [K in keyof typeof SHADOW_VALUES]: string } = SHADOW_VALUES;

export const FONT = {
  mono: "var(--font-mono), monospace", // IBM Plex Mono 500-700 : labels, chiffres « data »
  display: "var(--font-display)",      // titres d'insight
} as const;

/* Styles de texte prêts à étaler : style={{ ...TYPE.eyebrow, color: CLR.muted }} */
export const TYPE = {
  eyebrow: { fontFamily: FONT.mono, fontSize: 11, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase" },
  eyebrowSm: { fontFamily: FONT.mono, fontSize: 10, fontWeight: 700, letterSpacing: "0.08em", textTransform: "uppercase" },
} as const satisfies Record<string, CSSProperties>;
