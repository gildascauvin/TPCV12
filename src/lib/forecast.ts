/* Pronostic pour demain (15/12/2026, POC « Récupération × trajectoire », écrans 6 et 7) : ce que ta journée va coûter à
   ta récup de demain, et donc à ta progression, dans l'unité de l'onglet Objectifs (des jours de retard).

   Entrées : ton point forme du jour, ta séance du jour et les comportements notés depuis (pilule « Noter un
   comportement », table behavior_logs). Effets : les tiens (personalEffects, mesurés sans les autres écarts du même
   soir) quand on les a et que l'ajustement est actif, sinon des effets moyens. Norme : la même que l'anneau (70 ± 8
   sans historique, ta moyenne et ta variabilité des 21 derniers jours ensuite). Conversion en jours : celle de la
   courbe Objectifs (FATIGUE_DAYS_PER_SD). Jamais un chiffre de récup affiché : une tendance et des jours (14/12,
   Gildas : « Ta récup tournera autour de 62 », on comprend rien). */
import { BEHAVIOR_META } from "@/lib/behaviors";
import { difficultyWord } from "@/lib/loadRule";
import { compositeNorm } from "@/lib/wellnessBaseline";
import { computeBehaviorCorrelations, BEHAVIOR_CONFOUNDERS } from "@/lib/conseilsData";
import { FATIGUE_DAYS_PER_SD, MAX_LAG_DAYS } from "@/lib/progressionCurve";
import type { WellnessDaily } from "@/types";

export type BehaviorLog = { id?: string; key: string; logged_at: string; for_date: string };
type Row = Pick<WellnessDaily, "date" | "score" | "base_score" | "behaviors">;

/* Effets moyens sur le score du point forme du lendemain (points, échelle 0-100, écart-type ≈ 8). Prudents : un
   pronostic générique doit plutôt sous-estimer. Sortie seule −2,5 (15/12, Gildas : sans alcool ni coucher tard,
   une sortie pèse peu). */
export const DEFAULT_EFFECTS: Record<string, number> = {
  alcohol: -6, late_sleep: -5, tobacco: -4, travel: -4, heavy_meal: -3, social_out: -2.5, screen_late: -2, caffeine_late: -2,
  extra_session: -4,
  walk: 2, meditation: 2, nap: 2, stretching: 1.5, hydration: 1.5, reading: 1, cold_shower: 1,
};
/* Les écarts qui vont souvent ensemble (une soirée) : l'effet perso de chacun se mesure les soirs où il est SEUL parmi
   eux, sinon la sortie prend l'effet de l'alcool (15/12 : « Sortie sociale − 24 pts » sur le compte de Gildas). */
/* L'heure remplace l'adjectif (« tard ») : ces comportements ne comptent qu'à partir de leur seuil (heure locale). */
/* La séance du jour compte toujours (18/12, Gildas : « l'entraînement du jour pénalise à différents degrés selon le RPE »),
   calée sur les mots de l'anneau (difficultyWord) : facile ou modérée (1-4) −1, dure (5-7) −3, très dure (8+) −5. */
const sessionEffect = (diff: number) => (diff >= 8 ? -5 : diff >= 5 ? -3 : -1);
/* Ce qui reste demain de ton écart d'aujourd'hui à ta norme (une mauvaise nuit ne s'efface pas en une nuit). */
const CARRY = 0.35;
const DECAY = [1, 0.6, 0.4, 0.3];

/** Heure locale (fuseau du sportif côté serveur), la nuit comptant après minuit : 1 h = 25. */


/* Effets perso : LE calcul de l'app (computeBehaviorCorrelations), mêmes seuils et même historique que le rapport
   Comportements (15/12, Gildas : les jauges de l'Accueil doivent être celles du rapport). */
export function personalEffects(history: Row[]): Record<string, { impact: number; n: number }> {
  const out: Record<string, { impact: number; n: number }> = {};
  for (const c of computeBehaviorCorrelations(history as WellnessDaily[])) out[c.key] = { impact: c.impact, n: c.occurrences };
  return out;
}

/** Échelle des jauges, celle du rapport Comportements : le plus gros effet mesuré, 3 pts au moins. */
export const effectScale = (effects: Record<string, { impact: number }>, extra: number[] = []) =>
  Math.max(3, ...Object.values(effects).map(e => Math.abs(e.impact)), ...extra.map(Math.abs));

export type ForecastCause = { key: string; emoji: string; label: string; delta: number; personal: boolean; at?: string; logId?: string; detail?: string };
export type ForecastBoost = { key: string; emoji: string; label: string; impact: number; personal: boolean; rateGain: number };
export type Forecast = {
  trend: "down" | "flat" | "up"; days: number; causes: ForecastCause[]; boosts: ForecastBoost[]; personal: boolean; scale: number;
  /** Rythme de récup (16/12, POC écran 10, façon « pace of aging » de Whoop) : 1 = ta normale, 0,5 à 1,5, au dixième. */
  rate: number;
  /** Score de récup pronostiqué pour demain (même échelle que le point forme) : la zone de l'anneau de demain. */
  predicted: number;
};

/* Un écart d'1 écart-type à ta norme = 0,25× de rythme ; borné de 0,5× à 1,5×, au dixième (pas plus précis que ce qu'on sait). */
const RATE_PER_SD = 0.25;
const toRate = (gap: number, sd: number) => Math.round(Math.max(0.5, Math.min(1.5, 1 + RATE_PER_SD * gap / sd)) * 10) / 10;

/* Ce qui peut encore aider ce soir (15/12, Gildas : proposer les comportements positifs) : ceux qui t'aident le plus,
   mesurés chez toi sinon effet moyen ; pas ceux déjà notés, ni ceux qui ne t'aident pas, ni la sieste (le soir). */
const EVENING_BOOSTS = ["walk", "meditation", "stretching", "hydration", "reading", "cold_shower"];

export function computeForecast(input: {
  /** Score du point forme du jour (score ou base_score). */
  todayScore: number | null;
  /** Points forme d'avant aujourd'hui (norme + effets perso). */
  history: Row[];
  /** Séances du jour : la plus dure compte. */
  sessions: { done: boolean; rpe?: number | null; target_difficulty?: number | null; name?: string | null }[];
  /** Comportements notés pour le point forme de demain. */
  logs: BehaviorLog[];
  /** Effets perso (ajustement actif) ; sinon effets moyens. */
  personal: boolean;
}): Forecast | null {
  if (input.todayScore == null) return null;
  /* La norme de l'anneau. */
  const norm = compositeNorm(input.history);
  const mean = norm.mean, stdDev = Math.max(5, norm.stdDev);

  const mine = input.personal ? personalEffects(input.history) : {};
  const effectOf = (key: string) => mine[key]
    ? { d: mine[key].impact, personal: true }
    : { d: DEFAULT_EFFECTS[key] ?? 0, personal: false };

  const causes: ForecastCause[] = [];
  const seen = new Set<string>();
  [...input.logs].sort((a, b) => a.logged_at.localeCompare(b.logged_at)).forEach(l => {
    if (seen.has(l.key)) return;
    const meta = BEHAVIOR_META[l.key]; if (!meta) return;
    seen.add(l.key);
    const e = effectOf(l.key);
    causes.push({ key: l.key, emoji: meta.emoji, label: meta.label, delta: e.d, personal: e.personal, at: l.logged_at, logId: l.id });
  });
  const top = [...input.sessions].sort((a, b) => (b.rpe ?? b.target_difficulty ?? 0) - (a.rpe ?? a.target_difficulty ?? 0))[0];
  const diff = top ? top.rpe ?? top.target_difficulty ?? 0 : 0;
  if (top && diff >= 1) causes.unshift({ key: "session", emoji: "🔥", label: top.name?.trim() || "Séance du jour", detail: difficultyWord(diff).toLowerCase(), delta: sessionEffect(diff), personal: false });

  /* Le calcul borne un effet perso extrême (petit échantillon) ; la jauge, elle, montre l'effet mesuré. */
  const eff = (c: ForecastCause) => Math.max(-12, Math.min(6, c.delta));
  let delta = 0;
  causes.filter(c => c.delta < 0).sort((a, b) => a.delta - b.delta).forEach((c, i) => { delta += eff(c) * DECAY[Math.min(i, 3)]; });
  causes.filter(c => c.delta > 0).sort((a, b) => b.delta - a.delta).forEach((c, i) => { delta += eff(c) * DECAY[Math.min(i, 3)]; });
  const pred = mean + CARRY * (input.todayScore - mean) + delta;
  const gap = pred - mean;
  const raw = FATIGUE_DAYS_PER_SD * Math.max(0, -gap / stdDev);
  /* Le titre suit le rythme affiché (16/12, Gildas : « Récup en hausse » et la règle n'étaient pas toujours d'accord). */
  const rate = toRate(gap, stdDev);
  const trend = rate <= 0.9 ? "down" : rate >= 1.1 ? "up" : "flat";
  const days = trend === "down" ? Math.min(MAX_LAG_DAYS, Math.max(1, Math.round(raw))) : 0;
  const boosts = EVENING_BOOSTS.filter(k => !seen.has(k) && BEHAVIOR_META[k])
    .map(k => { const e = effectOf(k); return { key: k, emoji: BEHAVIOR_META[k].emoji, label: BEHAVIOR_META[k].label, impact: e.d, personal: e.personal, rateGain: Math.max(0.1, Math.round(RATE_PER_SD * Math.min(6, e.d) * DECAY[0] / stdDev * 10) / 10) }; })
    .filter(b => b.impact >= 0.3)
    .sort((a, b) => b.impact - a.impact).slice(0, 2);
  return { trend, days, causes, boosts, personal: causes.some(c => c.personal), scale: effectScale(mine, [...causes.map(c => c.delta), ...boosts.map(b => b.impact)]),
    rate, predicted: Math.round(Math.max(0, Math.min(100, pred))) };
}

/** Le poids d'une cause, en mots (la couleur ne dit rien seule). */
export function causeWeight(delta: number): string {
  if (delta <= -5) return "pèse fort";
  if (delta <= -3) return "pèse";
  if (delta < 0) return "pèse peu";
  return "aide";
}

/** « 0,8× » (virgule française). */
export const rateLabel = (r: number) => `${r.toFixed(1).replace(".", ",")}×`;

/** Sous l'intitulé « Pronostic de récup » : sans répéter « Récup ». */
export function forecastHeadlineShort(f: Forecast): string {
  return f.trend === "down" ? "En baisse demain" : f.trend === "up" ? "En hausse demain" : "Stable demain";
}
export function tipSub(f: Forecast): string {
  return f.trend === "down" ? "Ça limite la baisse de demain." : "Pour rester dans les temps demain.";
}

/* Découvertes « ✨ Nouveau sur toi » (récompense variable) : un effet perso qui vient de devenir fiable, une seule fois
   par comportement (clés annoncées en localStorage). Même mesure que le pronostic (personalEffects). */
export function newDiscovery(history: Row[], announced: string[]): { key: string; emoji: string; label: string; impact: number; occurrences: number } | null {
  const eff = personalEffects(history);
  const best = Object.entries(eff)
    .filter(([k, e]) => Math.abs(e.impact) >= 2 && e.n >= 3 && !announced.includes(k) && BEHAVIOR_META[k])
    .sort((a, b) => Math.abs(b[1].impact) - Math.abs(a[1].impact))[0];
  if (!best) return null;
  const meta = BEHAVIOR_META[best[0]];
  return { key: best[0], emoji: meta.emoji, label: meta.label, impact: best[1].impact, occurrences: best[1].n };
}

export function discoveryLine(d: { key: string; emoji: string; label: string; impact: number; occurrences: number }): string {
  const n = Math.abs(d.impact).toFixed(0);
  const alone = BEHAVIOR_CONFOUNDERS.includes(d.key) ? " sans autre écart" : "";
  return `${d.emoji} ${d.label}${alone} : ${d.impact > 0 ? "+" : "−"} ${n} pts de récup le lendemain chez toi, mesuré sur ${d.occurrences} jours.`;
}
