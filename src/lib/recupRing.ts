/* Anneau récup × séance (16/12/2026, POC « récup × charge » https://claude.ai/artifact/9dRTeu4qUFZv5NBhqxa7jH).
   Un seul axe, l'échelle de RPE : la jauge bleue = jusqu'où ta récup te permet d'aller, la zone = ta séance.
   La récup se lit avec le moteur du matin (autoregBand) : le haut de la bande « Maintenir » pour ta récup du jour.
   Ta norme = ce même haut pour une récup à ta moyenne (x = 50), 7,5. Jamais un 2e calcul : un jour de séance, le bout
   de la jauge se pose sur la cible du moteur (prévu + reco), donc dans / au-dessus / sous la zone = la reco elle-même. */
import { autoregBand, effectiveRecoveryX, pctToPoints, type AutoregSuggestion } from "@/lib/autoregulation";
import type { WellnessBaselineResult } from "@/lib/wellnessBaseline";

export const RECUP_NORM = autoregBand(50).hi;

export type RecupStatus = "Fatigué" | "Frais" | "En forme";
export type SeanceRel = "in" | "over" | "under";

export const recupFromX = (x: number) => Math.max(1, Math.min(10, autoregBand(Math.max(0, Math.min(100, x))).hi));
/* Brief 16/12 : sous ta norme (< norme − 0,1) = Fatigué, à ta norme = Frais, au-dessus (≥ norme + 0,5) = En forme. */
export const statusFromValue = (v: number): RecupStatus => (v >= RECUP_NORM + 0.5 ? "En forme" : v >= RECUP_NORM - 0.1 ? "Frais" : "Fatigué");
export const atNorm = (v: number) => v >= RECUP_NORM - 0.1;
export const statusFromX = (x: number): RecupStatus => statusFromValue(recupFromX(x));

export type RecupLevel = { x: number; value: number; status: RecupStatus };
export function recupLevel(wellness: number | null, baseline: WellnessBaselineResult | null | undefined, penalty = 0, shift = 0): RecupLevel | null {
  const x0 = effectiveRecoveryX(wellness, baseline, penalty);
  if (x0 == null) return null;
  const x = x0 + shift;
  return { x, value: recupFromX(x), status: statusFromX(x) };
}

/* Jour de séance : le bout de la jauge = la difficulté que ta récup permet pour cette séance (cible du moteur). */
export function recupTipForSeance(planned: number, suggestion: Pick<AutoregSuggestion, "reco"> | null | undefined) {
  return Math.max(1, Math.min(10, Math.round(planned + (suggestion ? pctToPoints(suggestion.reco) : 0))));
}

export function seanceRel(tip: number, low: number, high: number): SeanceRel {
  return tip < low - 0.15 ? "over" : tip > high + 0.15 ? "under" : "in";
}

/* Zone dessinée d'une séance de difficulté entière d (largeur d'un point, comme le POC). */
export const seanceZone = (d: number) => ({ low: d - 0.5, high: d + 0.5 });

/* Couleurs : vert dedans, rouge au-dessus de ta récup, bleu en dessous (toujours doublées d'un mot). */
export const REL_COLOR: Record<SeanceRel, [string, string, string]> = {
  in: ["#8fe0a8", "rgba(143,224,168,.18)", "rgba(143,224,168,.5)"],
  over: ["#ff6a32", "rgba(255,90,36,.2)", "rgba(255,90,36,.5)"],
  under: ["#7fb4c8", "rgba(127,180,200,.2)", "rgba(127,180,200,.5)"],
};
export const REL_WORDS: Record<SeanceRel, string> = { in: "Dans ta zone", over: "Au-dessus de ta récup", under: "Sous ta récup" };
export const REL_WORDS_HE: Record<SeanceRel, string> = { in: "Dans sa zone", over: "Au-dessus de sa récup", under: "Sous sa récup" };
/* Halo et fond selon l'état (POC ringPaint) : séance au-dessus = braise, récup basse = bleu froid, sinon vert. */
export const STATE_GLOW = { hot: "#d44000", cold: "#3f7f9a", ok: "#2f9e5a" } as const;

const BLUES: [number, string][] = [[0, "#1f3f63"], [4, "#2f5d8a"], [7, "#5f9fc4"], [10, "#a9ddf0"]];
function mix(a: string, b: string, t: number) {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map(i => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, "0")).join("");
}
export function recupBlue(v: number) {
  for (let i = 1; i < BLUES.length; i++) {
    if (v <= BLUES[i][0]) { const [a, ca] = BLUES[i - 1], [b, cb] = BLUES[i]; return mix(ca, cb, Math.max(0, (v - a) / (b - a))); }
  }
  return BLUES[BLUES.length - 1][1];
}
export const mixColor = mix;
