/* Ta progression (onglet Objectifs, 02/12/2026, POC « Se projeter » Xj5bDDG2NowLZeitdE2LiA).

   UNE courbe générale, illustrative, rattachée à aucun objectif : la progression prévue (régulière)
   et la tienne, qui décroche quand tu t'engages moins ou que ta vie pèse sur ta récup. Le verdict
   de l'onglet (dans les temps / en retard) vient d'elle seule, jamais du record estimé. Les objectifs
   ne sont que des dates posées dessus.

   Calcul (13/12/2026, Gildas) : modèle forme-fatigue de Banister, dont la fatigue intègre ton mode de vie déclaré au
   point forme (voir LE MODÈLE plus bas). Ta forme face à celle que tu aurais eue avec tes séances dans ta zone et sans
   écart ; retard = 42 j × la part qui te manque. Verdict : dans les temps jusqu'à ON_TRACK_DAYS, léger retard jusqu'à
   LATE_TRACK_DAYS, en retard au-delà. Aucun bouton ne remet le compteur à zéro. */

import type { WellnessDaily } from "@/types";
import { adviceOf, resolveFollow, type JudgedSession } from "@/lib/adviceJudge";
import { BEHAVIOR_META } from "@/lib/behaviors";
import { sessionZone, type ResultSession } from "@/lib/sessionInsight";
import { zoneRange } from "@/lib/autoregulation";
import { recupXOf, rpeRangeAt } from "@/lib/typicalRecovery";
import { proposalPersonal } from "@/lib/autoregPersonal";
import { computeWellnessBaselineAt, WELLNESS_BASELINE_WINDOW_DAYS, PRIOR_COMPOSITE, wellnessSignal } from "@/lib/wellnessBaseline";

export type CurveSession = JudgedSession & { id?: string; done: boolean; duration?: number | null };
export type SessionKind = "zone" | "lightened" | "kept_alert" | "harder" | "lighter" | "blind" | "skipped";
export type Cause = "night" | "travel" | "evening" | "recovery" | "none";

/* 13/12 (Gildas) : le mode de vie ne coûte plus par un tarif fixe : il coûte ce qu'il fait vraiment à ta récup du
   lendemain, lue dans ton point forme (voir LE MODÈLE). Les comportements servent à expliquer une récup basse. */
/** 13/12 : retard toléré (jours de ta charge de référence) : dans les temps jusqu'à 2, léger retard jusqu'à 4, en
 *  retard au-delà ; plafonné à 2 semaines comme avant (on revient d'une pause sans montagne à gravir). */
export const ON_TRACK_DAYS = 2, LATE_TRACK_DAYS = 4, MAX_LAG_DAYS = 14;
/** Jours de retard par écart-type de récup sous ta norme (TAU 42 × K_FAT 1/3 × Z_W 0,1, voir computeProgression) :
 *  la conversion que réutilise le pronostic de demain (forecast.ts). */
export const FATIGUE_DAYS_PER_SD = 42 * (1 / 3) * 0.1;
const LIFE_KEYS = ["alcohol", "social_out", "late_sleep", "screen_late", "heavy_meal", "caffeine_late", "tobacco", "travel"];  // 04/12 (Gildas) : une journée par séance dans ta zone (une sautée se rattrape en 2-3 séances)
const ON_TIME_DAYS = 0.25;
const HISTORY_WEEKS = 12;
/* Allégée et faite dans ta zone (04/12, Gildas) : presque pleine (une seule reste « dans les temps », même à 2 séances par semaine). Un point forme honnête ne doit rien coûter, sinon
   on pousse à se déclarer en forme. */
/* 12/12 (Gildas, « la cause coûte, la décision protège ») : une séance allégée retire de vrais jours (0,94 avant :
   0,1 jour, donc une soirée suivie d'un allègement ne coûtait rien). Forcer l'alerte (0,5) reste plus cher. */
const SCORE: Record<SessionKind, number> = { zone: 1, lightened: 0.8, kept_alert: 0.5, harder: 0.5, lighter: 0.5, blind: 0.5, skipped: 0 };

const DAY = 86400000;
const ms = (d: string) => Date.parse(`${d}T12:00:00Z`);
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDaysIso = (d: string, n: number) => iso(ms(d) + n * DAY);
const mondayOf = (d: string) => { const t = ms(d), wd = (new Date(t).getUTCDay() + 6) % 7; return iso(t - wd * DAY); };

/** Écart du RPE à la zone, en crans (0 dans la zone). */
/* Zone d'une séance faite (19/12/2026, Gildas : « tout aligner, le même calcul ») : les difficultés que la récup de ce
   jour-là permettait (rpeRangeAt), comme l'anneau ; l'ancienne zone de 2 points pour un jour sans point forme. */
export type RangeOf = (s: CurveSession) => { low: number; high: number } | null;
function zoneOf(s: CurveSession, rangeOf?: RangeOf): { low: number; high: number } | null {
  return rangeOf?.(s) ?? sessionZone(s as unknown as ResultSession);
}
export function zoneGap(s: CurveSession, rangeOf?: RangeOf): number {
  /* Faite vs CONSEILLÉ (02/12, Gildas), pas vs prévu : sans conseil enregistré ce jour-là (pas de point forme,
     ou séance d'avant l'enregistrement des conseils), le RPE n'est pas jugé. */
  if (s.rpe == null || !s.target_difficulty || !adviceOf(s)) return 0;
  const sz = zoneOf(s, rangeOf), z = sz ?? (({ zoneLow, zoneHigh }) => ({ low: zoneLow, high: zoneHigh }))(zoneRange(Math.round(s.target_difficulty), "low"));
  const r = Math.round(s.rpe);
  return r > z.high ? r - z.high : r < z.low ? r - z.low : 0;
}
export function classify(s: CurveSession, hasCheckin: boolean, rangeOf?: RangeOf): SessionKind {
  if (!s.done) return "skipped";
  const a = adviceOf(s);
  if (a?.proposed === "low" && !resolveFollow(s, "low").followed) return "kept_alert";
  /* Le RPE face à la zone de la séance, comme la courbe du Planning (planningCurve.inZone) : décision
     enregistrée, sinon proposition, sinon zone par défaut du prévu. Oublié avant le 02/12 (Gildas : « le
     16 juillet j'étais hors zone ») : une séance faite plus dure que sa zone comptait comme dans la zone. */
  const gap = zoneGap(s, rangeOf);
  if (gap > 0) return "harder";
  if (gap < 0) return "lighter";
  if (a?.proposed === "low") return "lightened";
  if (!a && !hasCheckin) return "blind";
  return "zone";
}

export function causeOf(w: Pick<WellnessDaily, "sleep" | "behaviors"> | undefined, kind: SessionKind): Cause {
  const b = w?.behaviors ?? [];
  if (b.includes("travel")) return "travel";
  if (b.includes("alcohol") || b.includes("social_out")) return "evening";
  if (b.includes("late_sleep") || b.includes("screen_late") || (w && w.sleep < 5)) return "night";
  return kind === "lightened" || kind === "kept_alert" ? "recovery" : "none";
}

export const CAUSE_META: Record<Cause, { icon: string; label: string }> = {
  night: { icon: "🌙", label: "Nuits courtes" },
  travel: { icon: "✈️", label: "Voyage" },
  evening: { icon: "🍷", label: "Soirées" },
  recovery: { icon: "🔋", label: "Récupération basse" },
  none: { icon: "⏸️", label: "Séances sautées" },
};

/* Les événements de vie déclarés au point forme (comportements négatifs, nuit courte), tous, qu'ils aient
   ou non coûté une séance : ils se posent sur la ligne d'événements au-dessus de la courbe. */
/* Filtrés (02/12, Gildas) : les événements RARES (≤ 20 % des jours de point forme, positifs comme négatifs) et
   ceux qui ont COÛTÉ une séance (déclarés le jour d'une séance allégée, faite malgré l'alerte ou sautée). */
export type CurveEvent = { key: string; icon: string; label: string; n: number; costly: boolean; positive: boolean };
const RARE_SHARE = 0.2;
/** Pourquoi la semaine a décroché, posé sous le ruban (02/12) : ce qui a coûté le plus, en mots. */
export type CurveReason = { icon: string; text: string; loss: number };
export type CurveDay = { date: string; lag: number };
/** Un jour du modèle (13/12, Banister sur charge efficace) : forme de fond (42 j), fatigue (7 j), forme du jour
 *  (fond − fatigue), ce que le jour a ajouté à la forme de fond (en %) et pourquoi. */
export type CurveWeek = { start: string; score: number | null; lag: number; cause: Cause | null; events: CurveEvent[]; reason: CurveReason | null };
export type FreinRow = { icon: string; label: string; sub: string; value: string; good?: boolean };
export type Progression = {
  status: "start" | "ok" | "slight" | "late";
  start: string; today: string;
  weeks: CurveWeek[];
  /** Retard jour par jour, EN JOURS, pour dessiner les décrochages d'un jour. */
  days: CurveDay[];
  /** Chaque sortie de route (jour jugé sous 1) avec sa raison et ce qu'elle a coûté en jours. */
  /** life : la fatigue d'une soirée de la veille (la bulle liste alors ses événements, comme le Planning). */
  drops: { date: string; grp: string; icon: string; text: string; loss: number; life?: boolean }[];
  lagDays: number;
  /** Le retard du jour en deux parts (16/12) : récup (point forme) + charge (fitness), leur somme = lagDays. */
  split: { recup: number; charge: number };
  line: string; title: string; rows: FreinRow[];
  /** Sous la courbe (02/12, Gildas : « lister davantage ce qui aide et ce qui pèche ») : séances des 4 dernières
   *  semaines + effet de chaque comportement sur la récup (les mêmes corrélations que l'Accueil). */
  helps: FreinRow[]; hurts: FreinRow[];
  /** Pour te remettre dans les temps : le geste à faire (d'après la dernière sortie de route) et combien de
   *  séances pleines il faut pour effacer le retard. */
  /** « Ton cap cette semaine » (02/12, Gildas : bilan + « pour revenir / rester » fusionnés) : le levier tiré de la
   *  semaine passée (sinon des 4 dernières), sa raison en mots, et le lundi de la semaine passée (ouvre son bilan). */
  next: { icon: string; text: string; sub: string; sessions: number; week: string } | null;
  /** Ce qui te garde sur ta trajectoire (02/12, Gildas : « comme pour les mauvaises, le faire pour le bien ») :
   *  semaines entières dans ta zone, retard rattrapé, bonnes habitudes (rares, ou qui montent ta récup). */
  goods: { date: string; grp: string; icon: string; text: string; loss: number }[];
  /** Fantôme du retour (04/12, POC « La piste ») : séances pleines dans ta zone pour effacer le retard, et ton rythme
   *  de séances par semaine (pour dessiner quand tu rejoins la trajectoire). */
  catchN: number; perWeek: number;
  /** 12/12 (Gildas, « la décision protège ») : jours évités en 4 semaines en allégeant quand l'app le conseillait,
   *  face à ce qu'aurait coûté l'alerte maintenue. */
  saved: number;
  /** Récup basse aujourd'hui, séance pas encore faite (04/12, Gildas) : ce que coûterait la séance sans alléger, en
   *  jours. La courbe l'annonce en pointillé (plonge puis remonte dans la zone) ; le point, lui, ne bouge pas. */
  dip: number;
};
/** Effet d'un comportement sur la récup (BehaviorCorrelation de conseilsData, mêmes seuils ±0,5 que l'Accueil). */
export type RecoveryEffect = { key: string; emoji: string; label: string; impact: number; occurrences: number };
const fmtPts = (x: number) => `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1).replace(".", ",")} pts`;

/** 12/12 : un coût en jours, signé (« −1,5 j »). */
/** 13/12 : ce que tu as perdu de forme de fond, en % (« −1,2 % »). */
const fmtDays = (x: number) => `${x > 0 ? "+" : "−"}${(Math.round(Math.abs(x) * 10) / 10).toString().replace(".", ",")} j`;
const plural = (n: number, w: string) => `${n} ${w}${n > 1 ? "s" : ""}`;

type WRow = Pick<WellnessDaily, "sleep" | "stress" | "recovery" | "motivation" | "behaviors">;
type Dim = "sleep" | "stress" | "recovery" | "motivation";
const DIMS: Dim[] = ["sleep", "stress", "recovery", "motivation"];
/** Valeur « plus haut = mieux » (le stress est la seule question inversée, comme checkinInsight). */
const oriented = (w: WRow, k: Dim) => (k === "stress" ? 11 - Number(w.stress) : Number(w[k]));

/** Un groupe de cause : son emoji (sous la courbe), ses mots (la phrase), son explication (au tap) et le levier. */
/* lever : le conseil de l'encadré, une phrase de moins de 10 mots (04/12, Gildas : moins de texte). */
type Group = { icon: string; one: string; many: string; f: boolean; tip: string; lever: string };
export const GROUPS: Record<string, Group> = {
  harder: { icon: "⬆️", one: "séance plus dure que conseillé", many: "séances plus dures que conseillé", f: true, tip: "Plus dure que conseillé", lever: "Arrête-toi aux charges conseillées." },
  lighter: { icon: "⬇️", one: "séance plus légère que conseillé", many: "séances plus légères que conseillé", f: true, tip: "Plus légère que conseillé", lever: "Va jusqu'aux charges conseillées." },
  kept_alert: { icon: "⚠️", one: "alerte maintenue", many: "alertes maintenues", f: true, tip: "Alerte maintenue", lever: "Allège ta séance les jours où tu es sous ta norme." },
  blind: { icon: "❔", one: "séance sans point forme", many: "séances sans point forme", f: true, tip: "Sans point forme", lever: "Fais ton point forme avant chaque séance." },
  /* Sous ton rythme (04/12, Gildas) : séances manquantes face au nombre par semaine que tu t'es fixé, prévues ou non. */
  missed: { icon: "📅", one: "séance manquante", many: "séances manquantes", f: true, tip: "Sous ton rythme", lever: "Tiens ton rythme de séances chaque semaine." },
  skipped: { icon: "⏸️", one: "séance sautée", many: "séances sautées", f: true, tip: "Séance sautée", lever: "Raccourcis ta séance plutôt que de la sauter." },
  recovery: { icon: "🔋", one: "jour sous ta norme", many: "jours sous ta norme", f: false, tip: "Sous ta norme · séance allégée", lever: "Protège ton sommeil les veilles de séance." },
  dim_sleep: { icon: "🌙", one: "nuit courte", many: "nuits courtes", f: true, tip: "Sommeil bas", lever: "Couche-toi plus tôt les veilles de séance." },
  dim_stress: { icon: "🧠", one: "jour de stress", many: "jours de stress", f: false, tip: "Stress élevé", lever: "Place tes séances dures les jours calmes." },
  dim_recovery: { icon: "🦵", one: "jour de courbatures", many: "jours de courbatures", f: false, tip: "Courbatures", lever: "Laisse 48 h entre deux séances dures." },
  dim_motivation: { icon: "😶", one: "jour sans envie", many: "jours sans envie", f: false, tip: "Envie basse", lever: "Sans envie, fais la version courte." },
  alcohol: { icon: "🍷", one: "soirée arrosée", many: "soirées arrosées", f: true, tip: "Alcool", lever: "Évite l'alcool la veille d'une séance dure." },
  social_out: { icon: "🎉", one: "sortie", many: "sorties", f: true, tip: "Sortie", lever: "Après une sortie, garde une séance légère." },
  travel: { icon: "✈️", one: "voyage", many: "voyages", f: false, tip: "Voyage", lever: "En déplacement, fais une séance courte." },
  late_sleep: { icon: "🌙", one: "coucher tardif", many: "couchers tardifs", f: false, tip: "Couché tard", lever: "Couche-toi plus tôt les veilles de séance." },
  screen_late: { icon: "📱", one: "soirée sur écran", many: "soirées sur écran", f: true, tip: "Écran tard", lever: "Coupe les écrans une heure avant de dormir." },
  heavy_meal: { icon: "🍔", one: "repas lourd", many: "repas lourds", f: false, tip: "Repas lourd", lever: "Allège le dîner la veille d'une séance dure." },
  caffeine_late: { icon: "☕", one: "café tardif", many: "cafés tardifs", f: false, tip: "Caféine tard", lever: "Pas de café après 14 h les veilles de séance." },
  tobacco: { icon: "🚬", one: "jour de tabac", many: "jours de tabac", f: false, tip: "Tabac", lever: "Réduis le tabac les veilles de séance." },
};
export const GOOD: Record<string, Group> = {
  week_zone: { icon: "🎯", one: "semaine dans ta zone", many: "semaines dans ta zone", f: true, tip: "Semaine entière dans ta zone", lever: "Continue aux charges conseillées." },
  in_zone: { icon: "🎯", one: "séance dans ta zone", many: "séances dans ta zone", f: true, tip: "Séance dans ta zone", lever: "Continue aux charges conseillées." },
  caught_up: { icon: "✅", one: "retard rattrapé", many: "retards rattrapés", f: false, tip: "Retard rattrapé", lever: "Continue aux charges conseillées." },
  stretching: { icon: "🧘", one: "séance d'étirements", many: "séances d'étirements", f: true, tip: "Étirements", lever: "Garde tes étirements." },
  meditation: { icon: "🧘‍♂️", one: "méditation", many: "méditations", f: true, tip: "Méditation", lever: "Garde tes méditations." },
  cold_shower: { icon: "🧊", one: "douche froide", many: "douches froides", f: true, tip: "Douche froide", lever: "Garde tes douches froides." },
  reading: { icon: "📖", one: "soirée lecture", many: "soirées lecture", f: true, tip: "Lecture", lever: "Garde la lecture le soir." },
  hydration: { icon: "💧", one: "jour bien hydraté", many: "jours bien hydratés", f: false, tip: "Bonne hydratation", lever: "Garde ta bouteille d'eau." },
  walk: { icon: "🚶", one: "marche détente", many: "marches détente", f: true, tip: "Marche détente", lever: "Garde tes marches les jours de repos." },
};
const NUM = ["", "un", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"];
export const say = (g: string, n: number) => { const m = GROUPS[g] ?? GOOD[g]; return `${n === 1 ? (m.f ? "une" : "un") : n <= 10 ? NUM[n] : String(n)} ${n === 1 ? m.one : m.many}`; };
export const list = (groups: [string, number][]) => { const p = groups.map(([g, n]) => say(g, n)); return p.length > 1 ? `${p.slice(0, -1).join(", ")} et ${p[p.length - 1]}` : p[0]; };
/** La phrase sous la courbe, dite à partir des emojis visibles (02/12, Gildas : le compte doit coller à ce qu'on voit). */
export function phraseOf(groups: [string, number][]): string {
  if (!groups.length) return "Tes dernières séances ont ralenti ta progression.";
  const many = groups.length > 1 || groups[0][1] > 1;
  return `${list(groups).replace(/^./, m => m.toUpperCase())} ${many ? "ont" : "a"} ralenti ta progression.`;
}
/** Le même, pour le positif : tous les groupes nommés, jamais « autres ». */
export function phraseGood(groups: [string, number][]): string {
  if (!groups.length) return "Tes séances tombent dans ta zone : tu gardes le cap.";
  const many = groups.length > 1 || groups[0][1] > 1;
  return `${list(groups).replace(/^./, m => m.toUpperCase())} ${many ? "te gardent" : "te garde"} sur ta trajectoire.`;
}

export function computeProgression(sessions: CurveSession[], wellness: (Pick<WellnessDaily, "date" | "sleep" | "stress" | "recovery" | "motivation" | "behaviors"> & Partial<WellnessDaily>)[], today: string, effects: RecoveryEffect[] = [],
  /** Départ commun (02/12) : la courbe au jour regardé et la courbe entière partagent les mêmes semaines. */
  startFrom?: string,
  /** Ton rythme (séances par semaine, fixé à l'inscription) et ton jour d'inscription (04/12) : chaque semaine
   *  terminée sous ce rythme compte les séances manquantes comme sautées, qu'elles aient été prévues ou non. Sans
   *  ça, arrêter de programmer gardait « dans les temps » indéfiniment. */
  opts: { freqTarget?: number | null; since?: string | null } = {}): Progression {
  wellness = wellness.filter(w => w.date <= today);
  const wByDate = new Map(wellness.map(w => [w.date, w]));
  const xOf = recupXOf(wellness as WellnessDaily[], sessions.filter(x => x.done && x.date <= today) as never);
  const rangeOf: RangeOf = x => rpeRangeAt(xOf, x.date, proposalPersonal(x as never));
  const past = sessions.filter(s => s.date < today || (s.date === today && s.done)).sort((a, b) => a.date.localeCompare(b.date));
  const since = opts.since && opts.since <= today ? opts.since : null;
  const first = since && since < (past[0]?.date ?? today) ? since : past[0]?.date ?? today;
  const floor = startFrom ?? addDaysIso(today, -HISTORY_WEEKS * 7);
  const start = mondayOf(first < floor ? floor : first);

  const declared = wellness.filter(w => w.date >= start), freq = new Map<string, number>();
  declared.forEach(w => {
    const keys = new Set(w.behaviors ?? []);
    if (w.sleep < 5 && !keys.has("late_sleep")) keys.add("short_night");
    keys.forEach(k => freq.set(k, (freq.get(k) ?? 0) + 1));
  });
  freq.forEach((n, k) => freq.set(k, n / Math.max(1, declared.length)));
  /* La CAUSE PROBABLE d'un jour qui coûte (02/12, Gildas) : le geste (plus dure, alerte maintenue…) ; pour une
     séance allégée ou sautée, l'événement de vie le plus RARE déclaré ce jour-là (un « couché tard » quotidien
     n'explique rien), sinon la question du point forme la plus basse face à ta moyenne (sommeil, stress, état
     physique, envie). Le même groupe donne l'emoji sous la courbe, la phrase et le levier. */
  const dimMean = (k: Dim) => { const v = wellness.map(w => oriented(w, k)).filter(x => Number.isFinite(x)); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : 5; };
  const means = Object.fromEntries(DIMS.map(k => [k, dimMean(k)])) as Record<Dim, number>;
  /* 03/12 (Gildas) : d'abord le comportement déclaré qui baisse le plus TA récup (corrélations < −0,5), plutôt que
     le geste ; le geste reste dans l'explication au tap. */
  const hurtImpact = new Map(effects.filter(e => e.impact < -0.5).map(e => [e.key, e.impact]));
  const GESTURE: Partial<Record<SessionKind, string>> = { harder: "plus dure que conseillé", lighter: "plus légère que conseillé", kept_alert: "alerte maintenue", blind: "sans point forme", skipped: "séance sautée", lightened: "séance allégée" };
  function groupOf(kind: SessionKind, w: WRow | undefined): { grp: string; text: string } {
    const gesture = GESTURE[kind] ?? "";
    const hurt = (w?.behaviors ?? []).filter(b => GROUPS[b] && hurtImpact.has(b)).sort((a, b) => hurtImpact.get(a)! - hurtImpact.get(b)!)[0];
    if (hurt) return { grp: hurt, text: `${GROUPS[hurt].tip} · ${gesture}` };
    if (kind === "harder" || kind === "lighter" || kind === "kept_alert" || kind === "blind") return { grp: kind, text: GROUPS[kind].tip };
    const rare = (w?.behaviors ?? []).filter(b => GROUPS[b] && (freq.get(b) ?? 0) <= RARE_SHARE).sort((a, b) => (freq.get(a) ?? 0) - (freq.get(b) ?? 0))[0];
    const dim = w ? DIMS.map(k => ({ k, d: oriented(w, k) - means[k] })).filter(x => x.d <= -1).sort((a, b) => a.d - b.d)[0]?.k : undefined;
    const g = rare ?? (dim ? `dim_${dim}` : kind === "skipped" ? "skipped" : "recovery");
    return { grp: g, text: g === "skipped" || g === "recovery" ? GROUPS[g].tip : `${GROUPS[g].tip} · ${gesture}` };
  }


  /* Un jugement par jour, la séance la plus dure, comme l'anneau du jour et la courbe du Planning (02/12). Hors de
     la zone, dans un sens comme dans l'autre (l'autorégulation vise la zone) : 1 cran coûte un quart de séance,
     2 crans ou plus une demi (Gildas, 02/12). */
  const byDay = new Map<string, CurveSession>();
  past.filter(s => s.date >= start).forEach(s => { const o = byDay.get(s.date); if (!o || (s.target_difficulty ?? 0) > (o.target_difficulty ?? 0)) byDay.set(s.date, s); });
  const judged = Array.from(byDay.values()).sort((a, b) => a.date.localeCompare(b.date)).map(s => {
    const w = wByDate.get(s.date);
    const kind = classify(s, !!w, rangeOf);
    /* 04/12 (Gildas) : 1 cran hors zone = une demi-séance, 2 crans ou plus = une séance entière (comme sautée). Un quart
       était trop indulgent : une séance dans la zone en effaçait deux trop dures. */
    const score = kind === "harder" || kind === "lighter" ? 1 - 0.5 * Math.min(2, Math.abs(zoneGap(s, rangeOf))) : SCORE[kind];
    const g = kind === "zone" ? null : groupOf(kind, w);
    return { date: s.date, kind, score, cause: kind === "zone" ? null : causeOf(w, kind), grp: g?.grp ?? null, why: g ? { icon: GROUPS[g.grp].icon, text: g.text } : { icon: "", text: "" } };
  });


  const spanWeeks = Math.max(1, (ms(today) - ms(start)) / (7 * DAY));
  /* Ton rythme (04/12, Gildas : « mon rythme c'est 5 ») : le plus haut entre celui déclaré à l'inscription et celui
     tenu sur les 4 dernières semaines complètes (jours de séance faits). Une séance vaut 7 / ce rythme. */
  const lastMonday = mondayOf(today), from4 = addDaysIso(lastMonday, -28);
  const held = Math.round(judged.filter(j => j.kind !== "skipped" && j.date >= from4 && j.date < lastMonday && j.date >= start).length / Math.max(1, Math.min(4, (ms(lastMonday) - ms(start < from4 ? from4 : start)) / (7 * DAY))));
  const rhythm = opts.freqTarget ? Math.min(7, Math.max(1, Math.round(opts.freqTarget), held)) : 0;
  const perWeek = rhythm || Math.min(7, Math.max(2, judged.length / spanWeeks)), perSession = 7 / perWeek;
  const jByDate = new Map(judged.map(j => [j.date, j]));
  /* Le mode de vie (13/12) : le comportement le plus coûteux pour TA récup ce jour-là, sinon le premier de la liste. */
  const harmless = new Set(effects.filter(e => e.impact >= 0).map(e => e.key)), imp = new Map(effects.map(e => [e.key, e.impact]));
  const lifeOf = (d: string): string | null => {
    const w = wByDate.get(d); if (!w) return null;
    const rare = (k: string) => (freq.get(k) ?? 0) <= RARE_SHARE;
    const ks = (w.behaviors ?? []).filter(b => LIFE_KEYS.includes(b) && !harmless.has(b) && rare(b));
    if (w.sleep < 5 && !(w.behaviors ?? []).includes("late_sleep") && rare("short_night")) ks.push("dim_sleep");
    return ks.sort((a, b) => (imp.get(a) ?? 0) - (imp.get(b) ?? 0))[0] ?? null;
  };
  /* LE MODÈLE (13/12/2026, Gildas : « ce qui est positif c'est quand la forme monte ; la fatigue vient de la charge ET
     du mode de vie ; un décrochage = pas assez, trop, ou le mode de vie qui ne suit pas ») : Banister (1975).
     1. Charge d'une séance = RPE réel × durée (Foster 2001). Rien n'est comparé au prévu.
     2. Fitness = moyenne sur 42 jours de la charge PLAFONNÉE à ta zone du jour : le surplus ne construit rien.
     3. Fatigue = ton ressenti du point forme face à ta moyenne des 4 semaines (voir plus bas) ; un jour sans point
        forme, la fatigue calculée de la charge entière (moyenne sur 7 jours, surplus compris) au-dessus de ta fitness.
     4. Forme = fitness − fatigue en trop / 3 (Banister, k2/k1 = 2 sur des constantes 42/7). Une soirée, une mauvaise
        nuit ou une charge mal encaissée se lisent dans le point forme du lendemain : elles coûtent ce qu'elles te font
        vraiment. Les comportements déclarés servent à l'expliquer, sans tarif fixe.
     5. Référence = TA forme moyenne des 6 semaines d'avant (13/12, Gildas : « ni Banister ni Hooper n'utilisent le
        prévu ») : dans les temps = tu tiens ou améliores ta forme. Retard = 42 j × la forme qui te manque face à elle,
        en jours de ta charge habituelle. PAS ASSEZ = ta fitness baisse ; TROP ou MODE DE VIE = ton point forme passe
        sous ta norme ; un deload bien fait (fitness un peu plus basse, mais plus frais) ne coûte rien.
     Départ au niveau de tes 4 premières semaines : juste dès J0. */
  const durOf = (x: CurveSession) => Number(x.duration) > 0 ? Number(x.duration) : 60;
  const TAU = 42, TAU_F = 7, K_FAT = 1 / 3;
  const doneAll = sessions.filter(x => x.done && x.date <= today);
  const loadOf = (x: CurveSession) => (x.rpe ?? x.target_difficulty ?? 5) * durOf(x);
  const capOf = (x: CurveSession) => x.rpe == null ? loadOf(x) : Math.max(0, Number(x.rpe) - Math.max(0, zoneGap(x, rangeOf))) * durOf(x);
  const median = (v: number[]) => { const o = [...v].sort((x, y) => x - y); return o[Math.floor(o.length / 2)]; };
  const typical = median(doneAll.map(capOf)) ?? 300;
  const capBy = new Map<string, number>(), rawBy = new Map<string, number>();
  const add = (m: Map<string, number>, d: string, v: number) => m.set(d, (m.get(d) ?? 0) + v);
  doneAll.forEach(x => { add(rawBy, x.date, loadOf(x)); add(capBy, x.date, capOf(x)); });
  const firstDone = doneAll.map(x => x.date).sort()[0] ?? start;
  let seedSum = 0; for (let i = 0; i < 28; i++) seedSum += capBy.get(addDaysIso(firstDone, i)) ?? 0;
  let ctl = seedSum / 28, atl = ctl;
  /* La fatigue (13/12, Gildas : « fitness de Banister, fatigue du point forme ») : ton ressenti du jour (sommeil,
     stress, courbatures, envie, comme le questionnaire de Hooper ; Saw 2016 : le ressenti suit la charge mieux que les
     mesures objectives) face à ta moyenne des 4 semaines d'avant. Fatigue en trop = fitness × (1 − ressenti / moyenne),
     négative un jour où tu te sens mieux que d'habitude. Repli un jour sans point forme : la fatigue calculée de la
     charge (Banister, 7 j) au-dessus de ta fitness. */
  /* 13/12 (Gildas : « utiliser les mêmes calculs que l'anneau plutôt qu'en inventer ») : la récup du jour est le
     z-score de l'anneau (wellnessBaseline : point forme face à ta moyenne et ta variabilité des 21 derniers jours, montre
     comprise, comportements exclus). Un écart d'un écart-type sous ta norme = 10 % de ta fitness en fatigue en trop. */
  const Z_W = 0.1;
  const wSorted = [...wellness].sort((a, b) => a.date.localeCompare(b.date));
  const zOf = (d: string): number | null => {
    const row = wByDate.get(d); if (!row) return null;
    const hist = wSorted.filter(x => x.date < d && x.date >= addDaysIso(d, -WELLNESS_BASELINE_WINDOW_DAYS - 7));
    const b = computeWellnessBaselineAt(hist as never, row as never);
    if (b?.composite.z != null) return b.composite.z;
    /* J0 (13/12, Gildas) : moins de 5 points forme, l'anneau lit le score en absolu ; ici, même a priori que lui
       (norme générale 70 ± 8, celle qui démarre le mélange progressif). Mal dormi ou stressé compte dès le 1er jour. */
    const s = wellnessSignal(row as never);
    return s == null ? null : (s - PRIOR_COMPOSITE.mean) / PRIOR_COMPOSITE.stdDev;
  };
  const formHist: { d: string; f: number; c: number }[] = [];
  const fatigueBy = new Map<string, { lag: number; z: number }>(), fitLagBy = new Map<string, number>();
  /* L'unité du retard : une journée de ta charge habituelle (fitness moyenne des 6 dernières semaines), jamais moins
     que ton rythme × ta séance type (sinon, avec très peu d'historique, un jour compterait pour des centaines). */
  let unit = Math.max(ctl, typical * perWeek / 7, 1);
  const dayUnit = () => unit;
  const dayLoss = new Map<string, number>(), days: CurveDay[] = [];
  /* 14/12 (Gildas) : le retard venu du point forme monte tout de suite mais ne redescend que de 1 jour par jour au plus
     (avant : il retombait à zéro dès le lendemain, 4-5 j rattrapés en une nuit). La fitness (Banister) n'est pas touchée. */
  const FAT_RECOVERY_PER_DAY = 1;
  let heldFat = 0, heldToday = 0;
  for (let d = firstDone < start ? firstDone : start; d <= today; d = addDaysIso(d, 1)) {
    const raw = rawBy.get(d) ?? 0, cap = capBy.get(d) ?? 0;
    ctl += (cap - ctl) / TAU; atl += (raw - atl) / TAU_F;
    /* Au-delà de ta zone : la charge en trop ne construit rien (elle ne fait que fatiguer, ce que lit le point forme). */
    if (raw > cap) dayLoss.set(d, (raw - cap) / dayUnit());
    const z = zOf(d);
    let excess: number;
    if (z != null) {
      /* Au démarrage (moins de 7 jours d'historique), la fitness est presque nulle : la fatigue se mesure à ta charge
         habituelle (rythme × séance type), sinon une nuit à 3 h ne pèserait rien à J0. */
      const scale = formHist.length >= 7 ? ctl : Math.max(ctl, dayUnit());
      excess = scale * Z_W * -Math.max(-3, Math.min(3, z));
      if (d >= start && excess > 0) fatigueBy.set(d, { lag: TAU * K_FAT * excess / dayUnit(), z });
    } else excess = atl - ctl;
    /* Forme = fitness − fatigue / 3 (Banister). Référence = TA forme moyenne des 6 semaines d'avant : être dans les temps,
       c'est tenir ou améliorer ta forme. Rien n'est comparé au prévu (13/12, Gildas). */
    const f = ctl - K_FAT * excess;
    while (formHist.length && formHist[0].d < addDaysIso(d, -TAU)) formHist.shift();
    /* Sans 7 jours d'historique : référence = ta fitness sans fatigue en trop (pas ta forme du jour, qui donnait
       toujours 0 j de retard). Seul le point forme peut alors te sortir de la trajectoire, pas le repli de charge. */
    const refF = formHist.length >= 7 ? formHist.reduce((a, x) => a + x.f, 0) / formHist.length : z != null ? ctl : f;
    const refC = formHist.length >= 7 ? formHist.reduce((a, x) => a + x.c, 0) / formHist.length : ctl;
    unit = Math.max(refC, typical * perWeek / 7, 1);
    if (d >= start) {
      const fatToday = z != null ? TAU * K_FAT * excess / dayUnit() : 0;
      heldFat = Math.max(fatToday, heldFat - FAT_RECOVERY_PER_DAY);
      const base = TAU * (refF - f) / dayUnit() - fatToday;
      days.push({ date: d, lag: Math.min(MAX_LAG_DAYS, Math.max(0, base + heldFat)) });
      if (d === today) heldToday = heldFat;
      if (refC > ctl) fitLagBy.set(d, TAU * (refC - ctl) / dayUnit());
    }
    formHist.push({ d, f, c: ctl });
  }
  const lag = days[days.length - 1]?.lag ?? 0;
  /* 16/12 (Gildas : « c'est la fitness et la récup qui créent ou pas le retard ») : le retard du jour en deux parts qui
     font toujours sa somme. Récup = la fatigue lue dans le point forme (retenue, elle redescend d'un jour par jour) ;
     charge = le reste, ta fitness sous ta moyenne des 6 dernières semaines (la charge au-delà de ta zone n'en construit pas). */
  const splitRecup = Math.min(lag, Math.max(0, heldToday));
  const split = { recup: Math.round(splitRecup * 10) / 10, charge: Math.round((lag - splitRecup) * 10) / 10 };
  const lossOf = (d: string) => dayLoss.get(d) ?? 0;
  /* Ce qui a fait bouger un jour : un geste d'entraînement (charge), ou ta récup basse (le point forme), expliquée par
     la soirée de la veille quand tu en as déclaré une. */
  const LOAD_GRPS = new Set(["harder", "kept_alert"]);
  const drops: Progression["drops"] = [
    ...judged.filter(j => j.grp && LOAD_GRPS.has(j.grp) && lossOf(j.date) > 0.05).map(j => ({ date: j.date, grp: j.grp!, ...j.why, loss: lossOf(j.date) })),
    ...Array.from(fatigueBy.entries()).filter(([, x]) => x.z < -0.5).map(([d, x]) => {
      const g = lifeOf(d), wd = wByDate.get(d), eve = (wd?.behaviors ?? []).some(b => BEHAVIOR_META[b] && !BEHAVIOR_META[b].positive);
      return { date: d, grp: g ?? "recovery", icon: g ? GROUPS[g].icon : "🔋", text: eve ? "Sous ta norme après ta soirée d'hier" : "Sous ta norme", loss: x.lag, life: eve };
    }),
  ].sort((a, b) => a.date.localeCompare(b.date));
  const lagOn = (d: string) => days[Math.min(days.length - 1, Math.round((ms(d) - ms(start)) / DAY))]?.lag ?? 0;

  const weeks: CurveWeek[] = [];
  for (let wk = start; wk <= today; wk = addDaysIso(wk, 7)) {
    const end = addDaysIso(wk, 7), inW = judged.filter(j => j.date >= wk && j.date < end);
    const score = inW.length ? inW.reduce((a, j) => a + j.score, 0) / inW.length : null;
    const lag = lagOn(addDaysIso(end, -1) > today ? today : addDaysIso(end, -1));
    const counts = new Map<Cause, number>();
    inW.forEach(j => { if (j.cause) counts.set(j.cause, (counts.get(j.cause) ?? 0) + 1); });
    const cause = score !== null && score < 1 ? Array.from(counts.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null : null;
    const ev = new Map<string, CurveEvent>();
    const costlyDays = new Set(inW.filter(j => j.kind !== "zone").map(j => j.date));
    wellness.filter(w => w.date >= wk && w.date < end).forEach(w => {
      const keys = (w.behaviors ?? []).filter(b => BEHAVIOR_META[b]);
      if (w.sleep < 5 && !keys.includes("late_sleep")) keys.push("short_night");
      keys.forEach(k => {
        const costly = costlyDays.has(w.date) && k !== "short_night" ? !BEHAVIOR_META[k].positive : costlyDays.has(w.date);
        if (!costly && (freq.get(k) ?? 0) > RARE_SHARE) return;
        const m = k === "short_night" ? { emoji: "🌙", label: "Nuit courte", positive: false } : BEHAVIOR_META[k];
        const e = ev.get(k) ?? { key: k, icon: m.emoji, label: m.label, n: 0, costly: false, positive: m.positive };
        e.n++; e.costly = e.costly || costly; ev.set(k, e);
      });
    });
    const loss = new Map<string, CurveReason>();
    inW.forEach(j => { if (j.score >= 1) return; const r = loss.get(j.why.text) ?? { ...j.why, loss: 0 }; r.loss += 1 - j.score; loss.set(j.why.text, r); });
    const reason = score !== null && score < 1 ? Array.from(loss.values()).sort((a, b) => b.loss - a.loss)[0] ?? null : null;
    weeks.push({ start: wk, score, lag, cause, reason, events: Array.from(ev.values()).sort((a, b) => Number(b.costly) - Number(a.costly) || b.n - a.n) });
  }
  const lagDays = Math.round(lag * 10) / 10;

  /* Ce qui te freine / ce qui t'aide : les 4 dernières semaines. */
  const from = addDaysIso(today, -28), recent = judged.filter(j => j.date >= from);
  const inZone = recent.filter(j => j.kind === "zone").length;
  const kept = recent.filter(j => j.kind === "kept_alert").length;

  /* 12/12 (Gildas, « la cause coûte ») : une ligne par cause (la même que sous la courbe : comportement déclaré,
     sinon le geste), avec ce qu'elle t'a coûté en jours sur 4 semaines, quel que soit ce que tu as fait ce jour-là. */
  const rows: FreinRow[] = [];
  const costBy = new Map<string, { n: number; loss: number }>();
  recent.filter(j => j.grp && LOAD_GRPS.has(j.grp) && lossOf(j.date) > 0.05).forEach(j => { const g = costBy.get(j.grp!) ?? { n: 0, loss: 0 }; g.n++; g.loss += lossOf(j.date); costBy.set(j.grp!, g); });
  Array.from(costBy.entries()).sort((a, b) => b[1].loss - a[1].loss).forEach(([g, v]) =>
    rows.push({ icon: GROUPS[g].icon, label: GROUPS[g].tip, sub: say(g, v.n).replace(/^./, m => m.toUpperCase()), value: fmtDays(-v.loss) }));
  /* Pas assez (13/12) : ta fitness sous sa moyenne des 6 dernières semaines, en jours. */
  const fitLag = fitLagBy.get(today) ?? 0;
  if (fitLag >= 0.5) rows.push({ icon: "📉", label: "Ta fitness baisse", sub: "Moins de charge que d'habitude ces dernières semaines", value: fmtDays(-fitLag) });
  /* La décision protège (brief du 12/12, recalculé sur Banister le 13/12) : faire le prévu un jour où l'app conseillait
     d'alléger, c'est dépasser ta zone ; ce surplus ne construit pas de fitness et ajoute de la fatigue. Allégée comme
     conseillé, la séance évite ce coût (« X j évités ») ; maintenue, elle l'a payé (« X j évitables »). */
  const recentDone = doneAll.filter(x => x.date >= from);
  const surplusDays = (x: CurveSession, load: number) => K_FAT * Math.max(0, load - capOf(x)) / dayUnit();
  const planOf = (x: CurveSession) => {
    const o = Number((x.autoreg_proposal as { original_difficulty?: number } | null)?.original_difficulty ?? x.target_difficulty ?? 0);
    const z = zoneOf(x, rangeOf);
    return z ? Math.max(0, o - z.high) * durOf(x) + capOf(x) : capOf(x);
  };
  const keptS = recentDone.filter(x => classify(x, true, rangeOf) === "kept_alert");
  const couldSave = Math.round(keptS.reduce((a, x) => a + surplusDays(x, loadOf(x)), 0) * 10) / 10;
  if (couldSave >= 0.1) rows.push({ icon: "🛡️", label: "En suivant l'app", sub: `${say("kept_alert", keptS.length).replace(/^./, m => m.toUpperCase())}, allégée${keptS.length > 1 ? "s" : ""} elle${keptS.length > 1 ? "s" : ""} t'aurai${keptS.length > 1 ? "en" : ""}t coûté moins`, value: `${fmtDays(couldSave).slice(1)} évitable${couldSave >= 2 ? "s" : ""}` });
  const lightS = recentDone.filter(x => classify(x, true, rangeOf) === "lightened");
  const saved = Math.round(lightS.reduce((a, x) => a + surplusDays(x, planOf(x)), 0) * 10) / 10;
  if (saved >= 0.1) rows.push({ icon: "🛡️", label: "Suivre l'app", sub: `${plural(lightS.length, "séance")} allégée${lightS.length > 1 ? "s" : ""} quand elle le conseillait`, value: `${fmtDays(saved).slice(1)} évité${saved >= 2 ? "s" : ""}`, good: true });
  if (recent.length) rows.push({ icon: "🎯", label: "Séances dans ta zone", sub: "C'est ce qui te fait avancer", value: `${inZone} sur ${recent.length}`, good: true });

  /* Verdict dès la 1re séance (04/12, Gildas) : « start » = aucune séance jugée encore. */
  /* 13/12 : le verdict suit ta forme de fond sur 4 semaines (± 2 % = elle se maintient). */
  /* 16/12 (Gildas : actif dès J0) : le point forme suffit à lancer le verdict, la 1re séance y ajoute la charge. */
  const anyCheckin = wellness.some(w => w.date >= start && w.date <= today);
  const status: Progression["status"] = !doneAll.length && !anyCheckin ? "start" : lag > LATE_TRACK_DAYS ? "late" : lag > ON_TRACK_DAYS ? "slight" : "ok";
  const grpLoss = new Map<string, { n: number; loss: number }>();
  recent.filter(j => j.score < 1 && j.grp).forEach(j => { const g = grpLoss.get(j.grp!) ?? { n: 0, loss: 0 }; g.n++; g.loss += 1 - j.score; grpLoss.set(j.grp!, g); });
  const topG = Array.from(grpLoss.entries()).sort((a, b) => b[1].loss - a[1].loss);
  const worst = effects.filter(e => e.impact < -0.5).sort((a, b) => a.impact - b.impact)[0];
  const lever = (g: string) => g === "recovery" && worst
    ? { icon: worst.emoji, text: `${worst.label} : à éviter les veilles de séance.` }
    : { icon: GROUPS[g].icon, text: GROUPS[g].lever };
  /* Le positif. */
  const goods: Progression["goods"] = [];
  const helpKeys = new Set(effects.filter(e => e.impact > 0.5).map(e => e.key));
  weeks.forEach(wk => {
    const inW = judged.filter(j => j.date >= wk.start && j.date < addDaysIso(wk.start, 7));
    if (inW.length >= 2 && inW.every(j => j.score >= 1)) goods.push({ date: inW[inW.length - 1].date, grp: "week_zone", icon: GOOD.week_zone.icon, text: GOOD.week_zone.tip, loss: inW.length });
  });
  for (let i = 1, was = false; i < days.length; i++) {
    if (days[i - 1].lag >= ON_TIME_DAYS) was = true;
    if (was && days[i].lag < 0.05 && days[i - 1].lag >= 0.05) { goods.push({ date: days[i].date, grp: "caught_up", icon: GOOD.caught_up.icon, text: GOOD.caught_up.tip, loss: 3 }); was = false; }
  }
  wellness.filter(w => w.date >= start).forEach(w => (w.behaviors ?? []).forEach(b => {
    if (!GOOD[b] || !((freq.get(b) ?? 0) <= RARE_SHARE || helpKeys.has(b))) return;
    goods.push({ date: w.date, grp: b, icon: GOOD[b].icon, text: GOOD[b].tip, loss: 1 });
  }));
  goods.sort((a, b) => a.date.localeCompare(b.date));
  const recentGood = goods.filter(g => g.date >= from);
  const topGood = Array.from(recentGood.reduce((m, g) => m.set(g.grp, (m.get(g.grp) ?? 0) + g.loss), new Map<string, number>()).entries()).sort((a, b) => b[1] - a[1]);
  const lastMon = addDaysIso(mondayOf(today), -7), thisMon = mondayOf(today);
  const lw = judged.filter(j => j.date >= lastMon && j.date < thisMon);
  /* Le conseil quand tu décroches lit tes 7 derniers jours (04/12) : la cause du verdict, pas la semaine d'avant. */
  const from7 = addDaysIso(today, -6), r7 = judged.filter(j => j.date >= from7 && j.date <= today);
  const lwBad = Array.from(r7.filter(j => j.score < 1 && j.grp).reduce((m, j) => { const o = m.get(j.grp!) ?? { n: 0, loss: 0 }; o.n++; o.loss += 1 - j.score; return m.set(j.grp!, o); }, new Map<string, { n: number; loss: number }>()).entries()).sort((a, b) => b[1].loss - a[1].loss);
  const lwIn = lw.filter(j => j.score >= 1).length;
  /* La raison du cap (03/12, Gildas) : les comportements déclarés la semaine passée qui baissent TA récup (mêmes
     corrélations que l'onglet Récupération), du plus pénalisant au moins. */
  const hurtKeys = new Map(effects.filter(e => e.impact < -0.5).map(e => [e.key, e.impact]));
  const lwHabits = Array.from(wellness.filter(w => w.date >= from7 && w.date <= today).reduce((m, w) => {
    (w.behaviors ?? []).forEach(b => { if (hurtKeys.has(b) && GROUPS[b]) m.set(b, (m.get(b) ?? 0) + 1); });
    return m;
  }, new Map<string, number>()).entries()).sort((a, b) => (hurtKeys.get(a[0]) ?? 0) * a[1] - (hurtKeys.get(b[0]) ?? 0) * b[1]);
  /* Séances dans ta zone pour effacer le retard : la moyenne glissante le ramène sous un quart de jour en 42 × ln(retard ÷ 0,25) jours. */
  const catchN = 0;
  /* Départ (04/12, Gildas : l'état le plus vu ; le point forme est déjà obligatoire pour entrer dans l'app) : ta
     ligne avance avec les séances faites dans ta zone, en forme. Donc : t'entraîner et soigner ta récup. */
  const next = status === "start" ? { icon: "🎯", text: "Entraîne-toi dans ta zone et soigne ta récup.", sub: "Ton premier point forme lance le calcul.", sessions: 0, week: lastMon }
    : status !== "ok"
      ? (lwBad.length ? { ...lever(lwBad[0][0]), sub: lwHabits.length ? `Ces 7 derniers jours : ${list(lwHabits)}, ce qui baisse ta récup.` : `Ces 7 derniers jours : ${list(lwBad.map(([g, v]) => [g, v.n]))}.`, sessions: catchN, week: lastMon }
        : topG.length ? { ...lever(topG[0][0]), sub: `${start > addDaysIso(today, -28) ? "Depuis ton inscription" : "Tes 4 dernières semaines"} : ${list(topG.map(([g, v]) => [g, v.n]))}.`, sessions: catchN, week: lastMon } : null)
      : { ...(topGood.length ? { icon: GOOD[topGood[0][0]].icon, text: GOOD[topGood[0][0]].lever } : { icon: "🎯", text: GOOD.week_zone.lever }),
        sub: lw.length ? `La semaine passée : ${lwIn} séance${lwIn > 1 ? "s" : ""} sur ${lw.length} dans ta zone.` : "Chaque séance dans ta zone te garde sur ta trajectoire.", sessions: 0, week: lastMon };
  /* Le matin d'une récup basse (décision du jour : alléger, séance pas encore faite). Le texte reste macro (04/12,
     Gildas) : la règle qui tient la trajectoire, pas la consigne du jour. */
  const todayPlanned = sessions.filter(s => s.date === today && !s.done);
  const lowToday = !sessions.some(s => s.date === today && s.done) && todayPlanned.some(s => adviceOf(s)?.proposed === "low");
  const dip = lowToday ? (1 - SCORE.kept_alert) * perSession : 0;
  const nextOut = lowToday && next
    ? { ...next, icon: "🔋", text: "Allège ta séance les jours où tu es sous ta norme.", sub: status === "late" || status === "slight" ? "C'est ce qui te ramène sur ta trajectoire." : "C'est ce qui te garde sur ta trajectoire." }
    : lowToday ? { icon: "🔋", text: "Allège ta séance les jours où tu es sous ta norme.", sub: "C'est ce qui te garde sur ta trajectoire.", sessions: 0, week: lastMon } : next;
  const line = status === "start"
    ? "Chaque séance faite dans ta zone fait avancer ta progression. Demain, ton point forme règle la suivante."
    : !doneAll.length ? (status === "ok" ? "Ton point forme lance le calcul : ta première séance y ajoutera ta charge." : "Ta récup du jour te met en retard : soigne ta soirée, ta première séance fera le reste.")
    : status !== "ok" ? phraseOf(topG.map(([g, v]) => [g, v.n])) : "Tes séances tombent dans ta zone : tu gardes le cap.";
  const title = status === "late" ? "CE QUI TE FREINE" : status === "start" ? "TON RENDEZ-VOUS" : "CE QUI T'AIDE";

  const recov = (e: RecoveryEffect): FreinRow => ({ icon: e.emoji, label: e.label,
    sub: `Ta récup ${e.impact > 0 ? "plus haute" : "plus basse"} les jours où tu le déclares (${plural(e.occurrences, "jour")})`, value: fmtPts(e.impact), good: e.impact > 0 });
  const helps = [...rows.filter(r => r.good), ...effects.filter(e => e.impact > 0.5).sort((a, b) => b.impact - a.impact).slice(0, 4).map(recov)];
  const hurts = [...rows.filter(r => !r.good), ...effects.filter(e => e.impact < -0.5).sort((a, b) => a.impact - b.impact).slice(0, 4).map(recov)];
  return { status, start, today, weeks, days, drops, lagDays, split, next: nextOut, goods, catchN, perWeek, saved, dip, line, title, rows: status === "start" ? [] : status === "ok" ? rows.filter(r => r.good) : rows, helps, hurts };
}
