/* Anneau récup × séance (16/12/2026, POC « récup × charge » https://claude.ai/artifact/9dRTeu4qUFZv5NBhqxa7jH).
   Un seul axe, l'échelle de RPE : la jauge bleue = jusqu'où ta récup te permet d'aller, la zone = ta séance.
   La récup se lit avec le moteur du matin (autoregBand) : le haut de la bande « Maintenir » pour ta récup du jour.
   Ta norme = ce même haut pour une récup à ta moyenne (x = 50), 7,5. Jamais un 2e calcul : un jour de séance, le bout
   de la jauge se pose sur la cible du moteur (prévu + reco), donc dans / au-dessus / sous la zone = la reco elle-même. */
import { AUTOREG_BAND_WIDTH, autoregBand, effectiveRecoveryX, pctToPoints, type AutoregSuggestion } from "@/lib/autoregulation";
import { computeWellnessBaselineAt, type WellnessBaselineResult } from "@/lib/wellnessBaseline";
import type { WellnessDaily } from "@/types";

export const RECUP_NORM = autoregBand(50).hi;

export type RecupStatus = "Fatigué" | "Frais" | "En forme";
export type SeanceRel = "in" | "over" | "under";

/* Pas de plafond à 10 (17/12) : au-dessus de x ≈ 72 la récup continue de monter (jusqu'à 10,5), sinon l'anneau
   affiché sur 0-100 resterait bloqué à 72. Le moteur compare ce bout à des difficultés ≤ 10 : « au-dessus » reste vrai. */
export const recupFromX = (x: number) => Math.max(1, autoregBand(Math.max(0, Math.min(100, x))).hi);
/* L'inverse : la récup sur 0-100, celle du graphique Récupération (percentile relatif, norme = 50). Une difficulté
   sous le bas de la bande (4,5) tombe à 0 : n'importe quelle récup la permet. */
export function xOfRecup(v: number): number {
  const p = (v - 4.5) / 6;
  if (p <= 0) return 0;
  if (p >= 1) return 100;
  return Math.max(0, Math.min(100, 50 + 9 * Math.log(p / (1 - p))));
}
/* 17/12 (Gildas : l'anneau et le graphique Récupération doivent dire la même chose) : mêmes seuils que les zones du
   graphique, 42 et 58 sur 0-100. Sous 42 = Fatigué, 42-58 = Frais (ta norme), au-dessus = En forme. */
export const RECUP_TIRED_X = 42, RECUP_FIT_X = 58;
export const statusFromX = (x: number): RecupStatus => (x >= RECUP_FIT_X ? "En forme" : x >= RECUP_TIRED_X ? "Frais" : "Fatigué");
export const statusFromValue = (v: number): RecupStatus => statusFromX(xOfRecup(v));
export const atNorm = (v: number) => xOfRecup(v) >= RECUP_TIRED_X;
/* Kicker de l'anneau du soir (17/12, Gildas : « aujourd'hui en forme · demain en forme, pas très vendeur ») : quand
   le niveau ne change pas de mot, on dit la tendance (≥ 3 points sur 0-100), sinon le titre dit déjà le nouveau mot. */
export function eveningKicker(today: number | null | undefined, tomorrow: number): string {
  if (today == null) return "Pronostic demain";
  const a = statusFromValue(today), b = statusFromValue(tomorrow), d = xOfRecup(tomorrow) - xOfRecup(today);
  const head = `Aujourd'hui ${a.toLowerCase()} · demain`;
  if (a !== b) return head;
  return `${head} ${d >= 3 ? "en hausse" : d <= -3 ? "en baisse" : "aussi"}`;
}

export type RecupLevel = { x: number; value: number; status: RecupStatus };
export function recupLevel(wellness: number | null, baseline: WellnessBaselineResult | null | undefined, penalty = 0, shift = 0, form: number | null = null): RecupLevel | null {
  const x0 = effectiveRecoveryX(wellness, baseline, penalty, form);
  if (x0 == null) return null;
  const x = x0 + shift;
  return { x, value: recupFromX(x), status: statusFromX(x) };
}

/* Jour de séance : le bout de la jauge = la difficulté que ta récup permet pour cette séance (cible du moteur). */
export function recupTipForSeance(planned: number, suggestion: Pick<AutoregSuggestion, "reco"> | null | undefined) {
  return Math.max(1, Math.min(10, Math.round(planned + (suggestion ? pctToPoints(suggestion.reco) : 0))));
}

/* Verdict lu sur le dessin (18/12/2026), la règle du moteur : la séance dépasse le bout de la jauge (bord haut de la
   zone au-delà) = au-dessus ; le bout de la jauge passe le seuil `under` (6 crans sous ta récup) = sous ; sinon dedans.
   Sans `under` : sous dès que la jauge dépasse la zone (ancienne règle). */
export function seanceRel(tip: number, low: number, high: number, under?: number | null): SeanceRel {
  if (under == null) return tip < low - 0.15 ? "over" : tip > high + 0.15 ? "under" : "in";
  const x = xOfRecup(tip);
  return x < xOfRecup(high) - 1e-6 ? "over" : x > xOfRecup(under) + 1e-6 ? "under" : "in";
}

/* Zone d'une séance (18/12/2026, Gildas : une zone étroite, « 2 à 3 », pas toute la plage tolérée) : ta séance sur un
   point de RPE, de prévue − 1 à prévue, posée sur l'échelle de la récup. Le moteur allège si la difficulté dépasse le
   haut de bande de ta récup (récup + « Me recaler » − signal appris) : le bord haut de la zone est placé là où ta récup
   rend la séance tout juste possible, donc « zone sous le bout de la jauge » = pas d'allègement. Il pousse si elle passe
   sous ce haut moins 6 : `under` = la récup à partir de laquelle il pousse. Tes réglages déplacent la zone, pas la jauge.
   Rendue dans l'unité de l'anneau (difficulté équivalente), que rAng replace sur 0-100. */
export type ZonePersonal = { shift?: number; shiftHigh?: number; penalty?: number } | null | undefined;
const clampX = (v: number) => Math.max(0, Math.min(100, v));
/* Récup minimale pour que la difficulté d passe sans allègement (la pénalité apprise ne joue que sous 58). */
function needX(d: number, personal?: ZonePersonal) {
  const need = xOfRecup(d) - (personal?.shift ?? 0), withPen = need - (personal?.penalty ?? 0);
  return clampX(withPen <= 58 ? withPen : Math.max(58.001, need));
}
export function seanceZoneFor(d: number, personal?: ZonePersonal) {
  const needHi = xOfRecup(d + AUTOREG_BAND_WIDTH) + (personal?.shiftHigh ?? 0);
  const under = clampX(needHi >= 58 ? needHi : Math.min(58, needHi - (personal?.penalty ?? 0)));
  return { low: recupFromX(needX(d - 1, personal)), high: recupFromX(needX(d, personal)), under: recupFromX(under) };
}

/* Récup affichée partout (18/12, Gildas : « il faut de la constance entre toutes ») : la carte Récup de Progression
   (aggregateFor : 70 % ressenti relatif, 30 % Forme), en valeur d'anneau. */
export function recupLevelFromPos(pos: number): RecupLevel {
  const x = Math.max(0, Math.min(100, pos * 100));
  return { x, value: recupFromX(x), status: statusFromX(x) };
}
/* Pronostic sur la même échelle : le score de demain pronostiqué, relatif à ta norme, avec la Forme du jour. */
export function pronosticRecupLevel(predicted: number, history: WellnessDaily[], tomorrowIso: string, form: number | null): RecupLevel | null {
  const synth = { date: tomorrowIso, score: predicted, base_score: predicted } as WellnessDaily;
  const base = computeWellnessBaselineAt(history.filter(w => w.date < tomorrowIso), synth);
  return recupLevel(predicted, base, 0, 0, form);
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
