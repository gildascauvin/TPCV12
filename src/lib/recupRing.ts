import { braiseScale } from "@/lib/ringColors";
/* Anneau récup × séance (16/12/2026, POC « récup × charge » https://claude.ai/artifact/9dRTeu4qUFZv5NBhqxa7jH).
   Un seul axe, l'échelle de RPE : la jauge bleue = jusqu'où ta récup te permet d'aller, la zone = ta séance.
   La récup se lit avec le moteur du matin (autoregBand) : le haut de la bande « Maintenir » pour ta récup du jour.
   Ta norme = ce même haut pour une récup à ta moyenne (x = 50), 7,5. Jamais un 2e calcul : un jour de séance, le bout
   de la jauge se pose sur la cible du moteur (prévu + reco), donc dans / au-dessus / sous la zone = la reco elle-même. */
import { autoregBand, effectiveRecoveryX, pctToPoints, recoveryNeedX, seanceZoneX, type AutoregSuggestion, type SeanceZonePersonal } from "@/lib/autoregulation";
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
export const xOfRecup = (v: number): number => recoveryNeedX(v);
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

/* Verdict lu sur le dessin (18/12/2026, Gildas : « le bout de la jauge dans le range = dans la zone ») : bout de la jauge
   avant la zone = au-dessus de ta récup, dedans = dans ta zone, après = sous ta récup. Le moteur lit la même zone
   (seanceZoneX), donc le verdict de l'anneau est toujours celui du moteur. */
export function seanceRel(tip: number, low: number, high: number): SeanceRel {
  const x = xOfRecup(tip);
  return x < xOfRecup(low) - 1e-6 ? "over" : x > xOfRecup(high) + 1e-6 ? "under" : "in";
}

/* Zone d'une séance de difficulté d (18/12/2026, POC https://claude.ai/artifact/NgeVxMaBqQE26T3X8iAeDi) : la plage de
   récup où le moteur garde la séance telle quelle, tes réglages compris. Rendue dans l'unité de l'anneau (difficulté
   équivalente), que rAng replace sur 0-100. */
export type ZonePersonal = SeanceZonePersonal;
export function seanceZoneFor(d: number, personal?: ZonePersonal) {
  const z = seanceZoneX(d, personal);
  return { low: recupFromX(z.lo), high: recupFromX(z.hi) };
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
/* Séance faite (jour passé ou ce soir) : la même lecture, au passé. */
export const REL_WORDS_DONE: Record<SeanceRel, string> = { in: "Bonne séance", over: "Plus dur que ta récup", under: "Il y avait de la marge" };
export const REL_WORDS_DONE_HE: Record<SeanceRel, string> = { in: "Bonne séance", over: "Plus dur que sa récup", under: "Il y avait de la marge" };
/* Halo et fond selon l'état (POC ringPaint) : séance au-dessus = braise, récup basse = bleu froid, sinon vert. */
export const STATE_GLOW = { hot: "#d44000", cold: "#3f7f9a", ok: "#2f9e5a" } as const;

function mix(a: string, b: string, t: number) {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map(i => Math.round(p(a, i) + (p(b, i) - p(a, i)) * t).toString(16).padStart(2, "0")).join("");
}
export const mixColor = mix;
/* Couleur de la récup par position sur 0-100 (18/12/2026, Gildas) : le dégradé de l'anneau de la prod (palette Braise,
   braiseScale), déroulé sur toute l'échelle. Anneau, jauge du Planning et courbe : une même récup a toujours la même
   couleur, plus un dégradé étiré du début de la jauge jusqu'à son bout. */
export const recupScaleColor = (x: number) => braiseScale(x);

/* Zone affichée (18/12/2026, Gildas : « 20 points de zone au plus ») : quand la zone de la séance est plus large, le
   pointillé est une fenêtre de 20 points qui suit le bout de la jauge sans sortir de la vraie zone (dedans, elle
   l'entoure ; dehors, elle se colle au bord le plus proche). Le verdict reste celui de la vraie zone. */
export const ZONE_VIEW = 20;
export function zoneView(z: { lo: number; hi: number }, x: number): { lo: number; hi: number } {
  if (z.hi - z.lo <= ZONE_VIEW) return z;
  const lo = Math.max(z.lo, Math.min(z.hi - ZONE_VIEW, x - ZONE_VIEW / 2));
  return { lo, hi: lo + ZONE_VIEW };
}
/* Couleur de la jauge selon la zone (18/12/2026, Gildas) : dégradé continu, rouge loin avant la zone (séance trop dure
   pour ta récup), vert au milieu, bleu après (séance trop facile). Sans séance : rouge côté fatigue, vert au jour type
   (`center`), bleu côté forme. `x` et la zone en récup 0-100. */
/* Couleurs de la palette Braise (ringColors.ts) et du halo (STATE_GLOW), pas de nouvelle teinte (design system, 18/12). */
const ZC = { red: "#d44000", amber: "#d6a24a", green: "#5fae7e", teal: "#4f9e94", blue: STATE_GLOW.cold };
function rampColor(v: number, st: [number, string][]) {
  for (let i = 1; i < st.length; i++) if (v <= st[i][0]) {
    const u = Math.max(0, (v - st[i - 1][0]) / Math.max(1e-6, st[i][0] - st[i - 1][0])), t = u * u * (3 - 2 * u);
    return mix(st[i - 1][1], st[i][1], t);
  }
  return st[st.length - 1][1];
}
/* 18/12 (Gildas, « les couleurs sont pas les bonnes ») : tout l'arc prend la couleur du bout (celle de zoneGaugeColor à
   la récup du jour), en dégradé depuis le fond. Avant, chaque point avait la couleur de sa position : le début de l'arc
   (récup basse) restait rouge même dans la zone. `t` 0..1 = position le long de l'arc, `bg` = couleur du fond. */
export function tipGradient(tip: string, t: number, bg: string) {
  return mix(bg, tip, 0.45 + 0.55 * Math.pow(Math.max(0, Math.min(1, t)), 1.2));
}

export function zoneGaugeColor(x: number, view: { lo: number; hi: number } | null, center = 50) {
  if (!view) return rampColor(x, [[Math.min(0, center - 60), ZC.red], [center - 22, ZC.amber], [center, ZC.green], [center + 22, ZC.teal], [Math.max(100, center + 60), ZC.blue]]);
  const c = (view.lo + view.hi) / 2;
  return rampColor(x, [[Math.min(view.lo - 30, -1), ZC.red], [view.lo - 15, ZC.amber], [c, ZC.green], [view.hi, ZC.teal], [Math.max(view.hi + 20, 101), ZC.blue]]);
}
