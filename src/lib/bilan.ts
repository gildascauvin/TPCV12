/* Bilan (2026-10-23, POC canvas Qx548NQG7ZrWgwQA28DYpp) — carrousel « ce que tes données ont appris »,
   par période (semaine, mois, depuis le début). Un écran par thème, chacun avec son seuil de données :
   sous le seuil, l'écran saute (jamais de chiffre creux ni inventé).

   Deux familles d'écrans :
   - les écrans DE LA PÉRIODE (régularité, charge, tendance, tests) ne lisent que la période ;
   - les écrans APPRIS (ce qui te prédit, tes biais, ce qui te fatigue, tes leviers, ressenti vs montre)
     lisent tout l'historique jusqu'à la fin de la période : une semaine seule n'a jamais assez de
     matière pour une corrélation honnête. La semaine n'en garde que 2.

   Historique synthétique de l'onboarding exclu (ligne datée avant l'inscription ET créée dans la
   demi-heure qui suit) : il ne doit jamais apparaître comme une vraie séance dans un bilan.

   Wording validé par Gildas : « soirée (alcool ou sortie) », « se paie le lendemain ». */

import { formAt } from "@/lib/checkinInsight";
import { acwrSeries, formPercentSeries, monotony, sessionLoad, type LoadPoint } from "@/lib/trainingLoad";
import { qualitativeDifficulty, computeAutoregSuggestion, type DifficultyWord, type AutoregDir } from "@/lib/autoregulation";
import { computeWellnessBaselineAt } from "@/lib/wellnessBaseline";
import { type AutoregDecisionRecord } from "@/lib/autoregDecisionRecord";
import { adviceOf, resolveFollow, judge, outcomeRight, HARDER_POINTS, EASIER_POINTS, type Outcome } from "@/lib/adviceJudge";
import { learnSignals, sessionTypes, FAMILY_LABEL, type AutoregProposal, type PersonalDim, type SessionFamily } from "@/lib/autoregPersonal";
import { SCALE_WORDS } from "@/lib/wellnessWords";
import { typicalRecovery } from "@/lib/typicalRecovery";

export type BilanPeriodKind = "week" | "month" | "all";
export type BilanPeriod = { kind: BilanPeriodKind; start: string; end: string };

export type BilanSession = { id?: string; date: string; name: string | null; notes?: string | null; rpe: number | null; target_difficulty: number | null; duration: number | null; done: boolean; created_at?: string | null; autoreg_decision?: AutoregDecisionRecord | null; autoreg_proposal?: AutoregProposal | null; autoreg_followed?: boolean | null };
export type BilanCheckin = {
  date: string; sleep: number; stress: number; recovery: number; motivation: number;
  score: number | null; behaviors: string[] | null; bedtime: string | null;
  device_sleep_minutes: number | null; device_hrv_ms: number | null; created_at?: string | null;
  /* Pour rejouer le moteur sur l'historique (baseline personnelle), facultatifs. */
  base_score?: number | null; device_resting_hr?: number | null; device_rhr_baseline?: number | null; device_hrv_baseline?: number | null;
};
export type BilanTest = { name: string; unit: string; date: string; value: number };
/* Séance à venir (non faite, 7 prochains jours) : relue par l'écran « La semaine qui vient ». */
export type BilanUpcoming = { date: string; name: string | null; notes?: string | null; target_difficulty: number | null };

export type Bar = { label: string; value: number; display: string; highlight?: boolean };
export type Compare = { label: string; part: number; total: number; highlight?: boolean };

export type BilanSlide = BaseSlide & { today?: TodayTag };
/* Point forme de ce matin (2026-11-03, POC GSXeRzonoyn2UdnD46L9ML v3) : l'écran qu'une réponse ou un
   comportement de ce matin fait remonter en tête du carrousel, avec la pastille « Toi ce matin : … ». */
export type TodayTag = { chip: string; key?: string };
type BaseSlide =
  | { kind: "regularite"; sessions: number; checkins: number; days: number; noGap: boolean; bars: Bar[] }
  | { kind: "charge"; pctInZone: number; daysHigh: number; daysCounted: number; daysLow?: number; daysAbove?: number; points?: { date: string; v: number }[]; mono?: { weeks: number; high: number } }
  /* Fitness et fatigue (2026-12-11, POC UNSXQgRjrYW3SVZgkaj9sz) : courbe de forme (Banister, ±8 %) seule ;
     fitness et fatigue dites en mots (MOVE_TEXT de metricCards.ts) selon leur direction sur la période. */
  | { kind: "fitness"; points: { date: string; v: number }[]; fresh: number; balanced: number; tired: number; fitDir: "up" | "down" | "flat"; fatDir: "up" | "down" | "flat" }
  | { kind: "ressenti"; sleepBars: Bar[]; crashes: number; crashesSeen: number }
  | { kind: "predit"; blocks: { title: string; rows: Compare[] }[]; lead?: { dim: PersonalDim; noun: string } }
  | { kind: "biais"; planned: DifficultyWord; feltWord: DifficultyWord; harder: number; total: number; points: { label: string; planned: number; felt: number }[]; accurate: { planned: DifficultyWord; ok: number; total: number } | null }
  | { kind: "fatigue"; soirees: number; normScore: number; nextScore: number; afterScore: number | null; hrv: { norm: number; next: number } | null; hard: { easy: number; hard: number } | null }
  | { kind: "leviers"; rows: LeverRow[]; unit: "sleep" | "score" }
  | { kind: "envie"; ok: { part: number; total: number }; tired: { part: number; total: number } | null }
  | { kind: "recup"; norm: number; families: { noun: string; days: number; steps: { label: string; felt: number; back: boolean }[]; n: number }[] }
  | { kind: "rythmes"; days: Bar[] | null; worst: string | null; next: string | null; soireeShare: number; nights: { one: { part: number; total: number }; two: { part: number; total: number } } | null }
  | { kind: "prochaine"; rows: { date: string; label: string; name: string; flag: string | null }[] }
  | { kind: "apercu"; inner: BilanSlide; says: string; chip: string | null }
  | { kind: "tendance"; months: Bar[]; lateNights: Bar[] | null; direction: "down" | "up" | "stable" }
  | { kind: "tests"; main: { name: string; unit: string; points: { date: string; value: number }[]; pct: number }; others: { name: string; from: string; to: string; pct: number }[] }
  | { kind: "conseils"; none: { same: number; harder: number; total: number }; low: { justified: number; judged: number; followed: number }; high: { right: number; judged: number }; strip: StripCell[]; trend: TrendPoint[]; lift: Lift; recal: Recal | null; currentShift: number; currentShiftHigh: number }
  | { kind: "suivre"; followed: { n: number; felt: number }; ignored: { n: number; felt: number }; shifted: boolean }
  | { kind: "partage"; kpis: { value: string; label: string }[]; line: string | null };

/* Une case de la frise des verdicts (« Mes conseils », écran post-séance) : le juge de adviceJudge.ts. */
export type LeverRow = { label: string; with: string; without: string; delta: string; positive: boolean; key?: string };
export type StripCell = { id?: string; date: string; outcome: Outcome };
/* Recalage proposé dans un sens : seuil cible, et ce que ça aurait changé sur l'historique rejoué. */
export type Recal = { dir: AutoregDir; shift: number; alertsNow: number; alertsThen: number; justifiedNow: number; justifiedThen: number; liftNow: number; liftThen: number };
export type TrendPoint = { month: string; label: string; rate: number; judged: number; recal: boolean };

export type Bilan = { period: BilanPeriod; slides: BilanSlide[]; title: string };

const SOIREE = new Set(["alcohol", "social_out"]);
const SOIREE_WIDE = new Set(["alcohol", "social_out", "tobacco"]);
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

const addDays = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
const daysBetween = (a: string, b: string) => Math.round((new Date(b + "T12:00:00").getTime() - new Date(a + "T12:00:00").getTime()) / 86400000);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
const hm = (m: number) => { const t = Math.round(m); return `${Math.floor(t / 60)} h ${String(t % 60).padStart(2, "0")}`; };
const isSoiree = (c: BilanCheckin) => (c.behaviors ?? []).some(b => SOIREE.has(b));
const declared = (c: BilanCheckin) => (c.sleep + (10 - c.stress) + c.recovery + c.motivation) / 4;
/* Forme RESSENTIE sur 100 : les 4 réponses du point forme seules. Ni `score` (qui retire déjà 3 pts par
   comportement négatif coché : comparer « soirée vs pas soirée » dessus est circulaire), ni
   `base_score` (qui intègre la VFC et la FC au repos de la montre). */
const felt = (c: BilanCheckin) => declared(c) * 10;

/* Lundi ISO d'une date. */
export function mondayOf(iso: string): string {
  const d = new Date(iso + "T12:00:00");
  const dow = (d.getDay() + 6) % 7;
  return addDays(iso, -dow);
}

export function periodFor(kind: BilanPeriodKind, anchor: string, since: string): BilanPeriod {
  if (kind === "week") { const s = mondayOf(anchor); return { kind, start: s, end: addDays(s, 6) }; }
  if (kind === "month") {
    const s = anchor.slice(0, 7) + "-01";
    const d = new Date(s + "T12:00:00"); d.setMonth(d.getMonth() + 1); d.setDate(0);
    return { kind, start: s, end: d.toISOString().slice(0, 10) };
  }
  return { kind, start: since, end: anchor };
}

/* Historique généré à l'inscription : daté avant le jour d'inscription et créé dans la demi-heure. */
export function isSynthetic(row: { date: string; created_at?: string | null }, signupAt: string): boolean {
  if (!row.created_at) return false;
  const signupDay = signupAt.slice(0, 10);
  return row.date < signupDay && new Date(row.created_at).getTime() <= new Date(signupAt).getTime() + 30 * 60000;
}

type Joined = { s: BilanSession; c: BilanCheckin | undefined; gap: number };

function regularite(period: BilanPeriod, sessions: BilanSession[], checkins: BilanCheckin[], today: string): BilanSlide | null {
  const end = period.end < today ? period.end : today;
  const days = daysBetween(period.start, end) + 1;
  const ss = sessions.filter(s => s.date >= period.start && s.date <= end);
  const cs = checkins.filter(c => c.date >= period.start && c.date <= end);
  if (ss.length + cs.length === 0) return null;
  let bars: Bar[];
  let noGap = false;
  if (period.kind === "week") {
    const L = ["L", "M", "M", "J", "V", "S", "D"];
    bars = L.map((label, i) => {
      const d = addDays(period.start, i);
      const load = ss.filter(s => s.date === d).reduce((a, s) => a + sessionLoad(s), 0);
      return { label, value: load, display: load ? String(Math.round(load)) : "" };
    });
  } else {
    const weeks: Bar[] = [];
    for (let m = mondayOf(period.start); m <= end; m = addDays(m, 7)) {
      const load = ss.filter(s => s.date >= m && s.date <= addDays(m, 6)).reduce((a, s) => a + sessionLoad(s), 0);
      weeks.push({ label: period.kind === "month" ? `${Number(m.slice(8))}/${Number(m.slice(5, 7))}` : MONTHS[Number(m.slice(5, 7)) - 1], value: load, display: String(Math.round(load)) });
    }
    while (weeks.length && weeks[0].value === 0) weeks.shift();
    bars = weeks;
    noGap = weeks.length >= 3 && weeks.every(w => w.value > 0);
  }
  return { kind: "regularite", sessions: ss.length, checkins: cs.length, days, noGap, bars };
}

/* Série de charge quotidienne pour les écrans Charge et Fitness : part de la 1re séance, jamais avant (des
   jours vides avant l'inscription tiraient la charge chronique vers 0, corrigé le 2026-10-24), et remonte
   42 jours avant la période pour que les moyennes soient construites dès son premier jour ; `full` = tout
   l'historique, comme l'onglet Récupération (la fitness pèse jusqu'à 252 jours en arrière). */
function loadSeries(period: BilanPeriod, sessions: BilanSession[], today: string, full = false) {
  const end = period.end < today ? period.end : today;
  const first = sessions.reduce((m, s) => (s.date < m ? s.date : m), "9999-12-31");
  const lead = addDays(period.start, -42);
  const from = full || lead < first ? first : lead;
  const byDay = new Map<string, number>();
  for (const s of sessions) byDay.set(s.date, (byDay.get(s.date) ?? 0) + sessionLoad(s));
  const series: LoadPoint[] = [];
  for (let d = from; d <= end; d = addDays(d, 1)) series.push({ date: d, load: byDay.get(d) ?? 0 });
  // Pas avant 28 jours d'historique : avant, la charge chronique n'est pas encore construite et les indices sortent de leur zone pour rien.
  return { series, end, mature: addDays(first, 28) };
}

function charge(period: BilanPeriod, sessions: BilanSession[], today: string): BilanSlide | null {
  const { series, end, mature } = loadSeries(period, sessions, today);
  const ac = acwrSeries(series);
  const idx = ac.map((_, i) => i).filter(i => series[i].date >= period.start && series[i].date >= mature && ac[i].value !== null);
  const inPeriod = idx.map(i => ac[i]);
  if (inPeriod.length < (period.kind === "week" ? 5 : 10)) return null;
  const inZone = inPeriod.filter(p => p.value! >= 0.8 && p.value! <= 1.3).length;
  const high = inPeriod.filter(p => p.value! > 1.5).length;
  /* 2026-11-03 : « sortie de ta zone » mélangeait trop chargé et pas assez ; les deux sont comptés à part. */
  const above = inPeriod.filter(p => p.value! > 1.3).length, below = inPeriod.filter(p => p.value! < 0.8).length;
  /* Monotonie de Foster par semaine complète (lundi-dimanche) de la période, seuil 2 (ÉLEVÉE dans metricCards). */
  let weeks = 0, monoHigh = 0;
  for (let m = mondayOf(period.start); addDays(m, 6) <= end; m = addDays(m, 7)) {
    if (m < period.start) continue;
    const i = series.findIndex(p => p.date === m);
    if (i < 0) continue;
    const v = monotony(series.slice(i, i + 7));
    if (v === null) continue;
    weeks++;
    if (v >= 2) monoHigh++;
  }
  // Semaine en cours (bilan de la semaine, pas encore de semaine complète) : les 7 derniers jours.
  if (!weeks && series.length >= 7) { const v = monotony(series.slice(-7)); if (v !== null) { weeks = 1; if (v >= 2) monoHigh = 1; } }
  return { kind: "charge", pctInZone: Math.round(100 * inZone / inPeriod.length), daysHigh: high, daysCounted: inPeriod.length, daysLow: below, daysAbove: above,
    points: idx.map(i => ({ date: series[i].date, v: ac[i].value! })), mono: weeks ? { weeks, high: monoHigh } : undefined };
}

/* Direction de la fitness sur la période (veille du 1er jour → dernier jour) et de la fatigue face à la
   fitness sur les 7 derniers jours : ±5 %, le seuil « stable » de fitnessFatigueTrend. */
function fitness(period: BilanPeriod, sessions: BilanSession[], today: string): BilanSlide | null {
  const { series, mature } = loadSeries(period, sessions, today, true);
  const ff = formPercentSeries(series);
  const idx = ff.map((_, i) => i).filter(i => series[i].date >= period.start && series[i].date >= mature && ff[i].value !== null);
  if (idx.length < (period.kind === "week" ? 5 : 10)) return null;
  const pts = idx.map(i => ({ date: series[i].date, v: ff[i].value! }));
  const dir = (cur: number, ref: number): "up" | "down" | "flat" => { const d = ref ? (cur - ref) / ref : 0; return d > 0.05 ? "up" : d < -0.05 ? "down" : "flat"; };
  const firstI = idx[0] > 0 && ff[idx[0] - 1].fitness !== null ? idx[0] - 1 : idx[0], lastI = idx[idx.length - 1];
  const last7 = idx.slice(-7);
  const fatDir = dir(mean(last7.map(i => ff[i].fatigue!)), mean(last7.map(i => ff[i].fitness!)));
  return {
    kind: "fitness", points: pts,
    fresh: pts.filter(p => p.v >= 8).length, tired: pts.filter(p => p.v <= -8).length, balanced: pts.filter(p => p.v > -8 && p.v < 8).length,
    fitDir: dir(ff[lastI].fitness!, ff[firstI].fitness!), fatDir,
  };
}

function ressenti(checkins: BilanCheckin[]): BilanSlide | null {
  const withSleep = checkins.filter(c => c.device_sleep_minutes && c.device_sleep_minutes > 120);
  if (withSleep.length < 14) return null;
  const sleepBars: Bar[] = [];
  for (let n = 1; n <= 10; n++) {
    const v = withSleep.filter(c => c.sleep === n).map(c => c.device_sleep_minutes!);
    if (v.length >= 5) sleepBars.push({ label: SCALE_WORDS.sleep.labels[n], value: mean(v), display: hm(mean(v)).replace(" h ", "h") });
  }
  if (sleepBars.length < 3) return null;
  // Le claim « ton ressenti vaut une montre » n'est montré que si la note suit vraiment la mesure.
  const increasing = sleepBars.every((b, i) => i === 0 || b.value >= sleepBars[i - 1].value - 10);
  if (!increasing) return null;
  sleepBars[sleepBars.length - 1].highlight = true;
  const hrv = checkins.filter(c => c.device_hrv_ms);
  let crashes = 0, crashesSeen = 0;
  if (hrv.length >= 14) {
    const hv = hrv.map(c => c.device_hrv_ms!);
    const m = mean(hv), sd = Math.sqrt(mean(hv.map(x => (x - m) ** 2)));
    const dm = mean(hrv.map(declared));
    // Hors lendemains de soirée : ceux-là, l'écran « ce qui te fatigue » les montre déjà.
    for (const c of hrv) if ((c.device_hrv_ms! - m) / sd < -1 && !(c.behaviors ?? []).some(b => SOIREE_WIDE.has(b))) { crashes++; if (declared(c) < dm) crashesSeen++; }
  }
  return { kind: "ressenti", sleepBars, crashes, crashesSeen };
}

/* Même calcul que la décision du jour (autoregPersonal.learnSignals) : la famille vient des
   catégories du parseur, jamais du nom de séance. Ce que le bilan montre ici est ce qui ajuste. */
const DIM_TEXT: Record<PersonalDim, [string, string, string]> = {
  stress: ["ton stress mental", "Stress léger ou plus", "Stress calme ou moins"],
  sleep: ["ton sommeil ressenti", "Sommeil correct ou moins", "Sommeil bon ou mieux"],
  recovery: ["ton état physique", "État physique correct ou moins", "État physique bien ou mieux"],
  motivation: ["ta motivation", "Motivation correcte ou moins", "Motivation bonne ou plus"],
};
/* « tes séances de force » : le type de séance en nom commun, pour les titres. */
const FAMILY_NOUN: Partial<Record<SessionFamily, string>> = {
  force: "force", puissance: "puissance", reactivite: "réactivité", vitesse: "vitesse", agilite: "agilité", endurance: "endurance",
  mobilite: "mobilité", technique: "technique", force_puissance: "force", vitesse_reactivite: "vitesse",
};
export const familyNoun = (f: SessionFamily) => FAMILY_NOUN[f] ?? FAMILY_LABEL[f].toLowerCase();

function predit(sessions: BilanSession[], checkins: BilanCheckin[]): BilanSlide | null {
  const sig = learnSignals(sessions.map(s => ({ date: s.date, notes: s.notes ?? null, rpe: s.rpe, target_difficulty: s.target_difficulty, done: s.done })), checkins);
  if (!sig.length) return null;
  return { kind: "predit", lead: { dim: sig[0].dim, noun: familyNoun(sig[0].family) }, blocks: sig.map(g => ({ title: `${FAMILY_LABEL[g.family]} · ${DIM_TEXT[g.dim][0]}`, rows: [
    { label: DIM_TEXT[g.dim][1], part: g.low.part, total: g.low.total, highlight: true },
    { label: DIM_TEXT[g.dim][2], part: g.high.part, total: g.high.total },
  ] })) };
}

/* ── Le moteur rejoué sur l'historique (pistes 1 et 3) ──────────────────────────────────────────
   Pour chaque séance faite avec un point forme le même jour : la reco cliquée (autoreg_decision), sinon
   celle figée le matin (autoreg_proposal), sinon le moteur rejoué ce jour-là avec les seules données
   d'avant (baseline, charge chronique). Les deux curseurs (alléger, pousser) peuvent varier : c'est ce
   qui permet de proposer « Me recaler » avec ce que ça aurait changé. Chaque séance est jugée par la
   règle unique d'adviceJudge.ts, réalisé compris (clic, correction, texte comparé au matin). */
type ReplayRow = { s: BilanSession; c: BilanCheckin; original: number; dirAt: (low: number, high: number) => AutoregDir | null; outcomeAt: (low: number, high: number) => Outcome };
function replay(sessions: BilanSession[], checkins: BilanCheckin[]): ReplayRow[] {
  const byDate = new Map(checkins.map(c => [c.date, c]));
  const out: ReplayRow[] = [];
  for (const s of [...sessions].sort((a, b) => a.date.localeCompare(b.date))) {
    const c = byDate.get(s.date);
    if (!c || !s.target_difficulty || s.rpe === null) continue;
    const fixed = adviceOf(s);
    let cache: { base: ReturnType<typeof computeWellnessBaselineAt>; pen: number /* Forme */; hab: number | null } | null = null;
    const ctx = () => cache ?? (cache = {
      base: computeWellnessBaselineAt(checkins.filter(x => x.date < s.date && x.date >= addDays(s.date, -35)) as never, c as never),
      /* 18/12/2026 : la Forme remplace la pénalité chronique (récupération de l'app, recoveryX). */
      pen: formAt(sessions.filter(x => x.date < s.date) as never, s.date) ?? NaN,
      hab: typicalRecovery(checkins.filter(x => x.date < s.date) as never, sessions as never, s.date),
    });
    const dirAt = (lo: number, hi: number) => fixed ? fixed.proposed : computeAutoregSuggestion(c.score, s.target_difficulty, ctx().base, 0, lo, hi, Number.isNaN(ctx().pen) ? null : ctx().pen, ctx().hab)?.dir ?? null;
    const original = fixed?.original ?? s.target_difficulty;
    out.push({ s, c, original, dirAt, outcomeAt: (lo, hi) => { const d = dirAt(lo, hi); return judge(d, original, s.rpe!, resolveFollow(s, d)); } });
  }
  return out;
}


const RECAL_MAX = 15;

/* Historique des recalages (2026-10-24, profiles.autoreg_recal_events) : sert à rejouer chaque jour
   avec le seuil qui était en vigueur ce jour-là (courbe honnête), et à ne pas réappliquer un recalage
   que le sportif a annulé. Sans historique : les seuils actuels pour tout l'historique (comptes
   d'avant le 2026-10-24). */
export type RecalEvent = { at: string; dir: AutoregDir; from: number; to: number; liftBefore?: number; liftAfter?: number; undone?: boolean; source: "auto" | "manual" | "seed" };
type Shifts = { lo: number; hi: number };
function shiftsOn(events: RecalEvent[], cur: Shifts): (date: string) => Shifts {
  const live = events.filter(e => !e.undone).sort((x, y) => x.at.localeCompare(y.at));
  if (!live.length) return () => cur;
  return date => {
    const s = { lo: 0, hi: 0 };
    for (const e of live) if (e.at <= date) { if (e.dir === "low") s.lo = e.to; else s.hi = e.to; }
    return s;
  };
}
const histOutcome = (r: ReplayRow, on: (d: string) => Shifts) => { const s = on(r.s.date); return { d: r.dirAt(s.lo, s.hi), o: r.outcomeAt(s.lo, s.hi) }; };

/* Le rapport qui a du sens (2026-10-24, Gildas) : quand l'app conseille, la séance donne-t-elle plus
   souvent raison que les jours où elle ne dit rien ? Même critère des deux côtés : alléger → séance
   ≥ 1 point au-dessus du prévu ; pousser → ≥ 1 point en dessous. Les séances suivies (allégées /
   poussées) sortent du calcul : leur ressenti ne dit plus rien de la séance prévue. Contrairement au
   taux de conseils confirmés, ce rapport ne monte pas quand l'app se tait (une app muette ferait
   87 % de conseils confirmés sur les données de Gildas). ratio null = pas assez de données. */
export type Lift = { dir: AutoregDir; hit: number; total: number; baseHit: number; baseTotal: number; ratio: number | null };
const LIFT_MIN_ALERTS = 5, LIFT_MIN_BASE = 10;
function liftOf(rows: ReplayRow[], dir: AutoregDir, on: (d: string) => Shifts): Lift {
  let hit = 0, total = 0, baseHit = 0, baseTotal = 0;
  for (const r of rows) {
    const sh = on(r.s.date), d = r.dirAt(sh.lo, sh.hi);
    if (d !== dir && d !== null) continue;
    if (d === dir && resolveFollow(r.s, d).followed) continue;
    const g = Math.round(r.s.rpe!) - Math.round(r.original);
    const ev = dir === "low" ? g >= HARDER_POINTS : g <= -EASIER_POINTS;
    if (d === dir) { total++; if (ev) hit++; } else { baseTotal++; if (ev) baseHit++; }
  }
  const ratio = total >= LIFT_MIN_ALERTS && baseTotal >= LIFT_MIN_BASE ? (hit / total) / Math.max(baseHit / baseTotal, 1 / (2 * baseTotal)) : null;
  return { dir, hit, total, baseHit, baseTotal, ratio };
}
const uniform = (lo: number, hi: number) => () => ({ lo, hi });

/* Recalage dans un sens (2026-10-24 soir : objectif changé) : déclenché quand les conseils de ce type
   (≥ 10 jugés) ne font pas mieux que les jours sans conseil (rapport < 1,2) ; le seuil retenu est celui
   qui fait le plus monter le rapport (+ 0,15 au moins), en gardant au moins 5 conseils et un tiers de
   ceux d'aujourd'hui : il ne peut pas gagner en se taisant. Pas de 5, plafond 15. Un recalage annulé
   n'est jamais reproposé à l'identique. */
function recalFor(rows: ReplayRow[], dir: AutoregDir, lo: number, hi: number, events: RecalEvent[] = []): Recal | null {
  const cur = dir === "low" ? lo : hi;
  const now = liftOf(rows, dir, uniform(lo, hi));
  if (now.total < 10 || now.ratio === null || now.ratio >= 1.2 || cur >= RECAL_MAX) return null;
  const refused = new Set(events.filter(e => e.undone && e.dir === dir).map(e => e.to));
  let best: { sh: number; l: Lift } | null = null;
  for (let sh = cur + 5; sh <= RECAL_MAX; sh += 5) {
    if (refused.has(sh)) continue;
    const l = liftOf(rows, dir, dir === "low" ? uniform(sh, hi) : uniform(lo, sh));
    if (l.ratio === null || l.total < Math.max(LIFT_MIN_ALERTS, Math.ceil(now.total / 3))) continue;
    if (l.ratio >= now.ratio + 0.15 && (!best || l.ratio > best.l.ratio!)) best = { sh, l };
  }
  if (!best) return null;
  return { dir, shift: best.sh, alertsNow: now.total, alertsThen: best.l.total, justifiedNow: now.hit, justifiedThen: best.l.hit, liftNow: Math.round(now.ratio * 10) / 10, liftThen: Math.round(best.l.ratio! * 10) / 10 };
}

function strip(rows: ReplayRow[], on: (d: string) => Shifts, n = 14): StripCell[] {
  return rows.map(r => ({ id: r.s.id, date: r.s.date, outcome: histOutcome(r, on).o })).filter(x => outcomeRight(x.outcome) !== null).slice(-n);
}

/* Taux de conseils confirmés mois par mois, avec le seuil de chaque jour (≥ 3 conseils jugés dans le
   mois). C'est ce qui montre si le calibrage s'améliore avec le temps. */
function trend(rows: ReplayRow[], on: (d: string) => Shifts, events: RecalEvent[]): TrendPoint[] {
  const by = new Map<string, { right: number; judged: number }>();
  for (const r of rows) { const ok = outcomeRight(histOutcome(r, on).o); if (ok === null) continue; const k = r.s.date.slice(0, 7); const m = by.get(k) ?? { right: 0, judged: 0 }; m.judged++; if (ok) m.right++; by.set(k, m); }
  const recalMonths = new Set(events.filter(e => !e.undone).map(e => e.at.slice(0, 7)));
  return Array.from(by).filter(([, m]) => m.judged >= 3).sort((x, y) => x[0].localeCompare(y[0]))
    .map(([k, m]) => ({ month: k, label: MONTHS[Number(k.slice(5, 7)) - 1].replace(".", ""), rate: Math.round((m.right / m.judged) * 100), judged: m.judged, recal: recalMonths.has(k) }));
}

/* « Conseils vérifiés » (2026-10-24) : dès le 1er conseil jugé, avec la frise ; les barres arrivent
   avec leurs données. Chaque jour est compté avec le seuil qui était en vigueur ce jour-là. Un
   « Alléger » suivi et bien passé sort des comptes. */
function conseils(rows: ReplayRow[], lo: number, hi: number, events: RecalEvent[]): BilanSlide | null {
  const on = shiftsOn(events, { lo, hi });
  const at = rows.map(r => histOutcome(r, on));
  const none = at.filter(x => x.d === null), low = at.filter(x => x.d === "low"), high = at.filter(x => x.d === "high");
  const cells = strip(rows, on);
  if (!cells.length) return null;
  const recal = recalFor(rows, "low", lo, hi, events) ?? recalFor(rows, "high", lo, hi, events);
  return {
    kind: "conseils",
    none: { same: none.filter(x => x.o === "none_same").length, harder: none.filter(x => x.o === "none_harder").length, total: none.length },
    low: { justified: low.filter(x => x.o === "justified").length, judged: low.filter(x => x.o === "justified" || x.o === "margin").length, followed: low.filter(x => x.o === "followed_ok").length },
    high: { right: high.filter(x => x.o === "push_right").length, judged: high.length },
    strip: cells, trend: trend(rows, on, events), lift: liftOf(rows, "low", on), recal, currentShift: lo, currentShiftHigh: hi,
  };
}

type RecalInput = { sessions: BilanSession[]; checkins: BilanCheckin[]; signupAt: string; shift: number; shiftHigh: number; events?: RecalEvent[] };
const realRows = (input: RecalInput) => replay(input.sessions.filter(s => s.done && s.rpe !== null && !isSynthetic(s, input.signupAt)), input.checkins.filter(c => !isSynthetic(c, input.signupAt)));

/* Les comptes de l'écran post-séance : les 14 derniers conseils jugés, même règle que le bilan. */
export function computeAccounts(input: RecalInput): { right: number; judged: number; strip: StripCell[]; lift: Lift } | null {
  const rows = realRows(input), on = shiftsOn(input.events ?? [], { lo: input.shift, hi: input.shiftHigh });
  const cells = strip(rows, on);
  if (!cells.length) return null;
  return { right: cells.filter(c => outcomeRight(c.outcome)).length, judged: cells.length, strip: cells, lift: liftOf(rows, "low", on) };
}

/* Tous les conseils jugés d'un sportif, sans limite (bilan du groupe, 2026-10-26) : même règle et
   mêmes seuils du jour que la frise. */
export function allVerdicts(input: RecalInput): StripCell[] {
  return strip(realRows(input), shiftsOn(input.events ?? [], { lo: input.shift, hi: input.shiftHigh }), Infinity);
}

/* Recalage automatique (2026-10-24) : vérifié après chaque séance notée, côté serveur. */
export function checkRecal(input: RecalInput): Recal | null {
  const rows = realRows(input), ev = input.events ?? [];
  return recalFor(rows, "low", input.shift, input.shiftHigh, ev) ?? recalFor(rows, "high", input.shift, input.shiftHigh, ev);
}

/* Suivre ou pas (piste 3) : les jours où l'app proposait d'alléger, forme ressentie le lendemain
   selon que le sportif a allégé ou gardé sa séance. Allégé = clic, correction ou texte allégé ; sinon
   (beaucoup s'ajustent pendant la séance sans rien écrire), séance ressentie sous le prévu ou
   nettement plus courte que ses séances de même difficulté. */
function suivre(rows: ReplayRow[], checkins: BilanCheckin[], currentShift: number): BilanSlide | null {
  const byDate = new Map(checkins.map(c => [c.date, c]));
  const durBy = new Map<number, number[]>();
  for (const r of rows) if (r.s.duration) { const k = wordIdx(r.s.target_difficulty!); durBy.set(k, [...(durBy.get(k) ?? []), r.s.duration]); }
  const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); return a[Math.floor(a.length / 2)]; };
  const low = rows.filter(r => r.dirAt(0, 0) === "low");
  const f: number[] = [], g: number[] = [];
  for (const r of low) {
    const next = byDate.get(addDays(r.s.date, 1));
    if (!next || (next.behaviors ?? []).some(b => SOIREE_WIDE.has(b))) continue;
    const md = durBy.get(wordIdx(r.s.target_difficulty!));
    const fo = resolveFollow(r.s, "low");
    const known = fo.source === "click" || fo.source === "answer" || (fo.source === "text" && fo.followed);
    const followed = known ? fo.followed : (r.s.rpe! < r.s.target_difficulty! || (!!r.s.duration && !!md && r.s.duration < 0.9 * median(md)));
    (followed ? f : g).push(felt(next));
  }
  if (f.length < 5 || g.length < 5) return null;
  return { kind: "suivre", followed: { n: f.length, felt: mean(f) }, ignored: { n: g.length, felt: mean(g) }, shifted: currentShift > 0 };
}

/* Regroupé par difficulté PRÉVUE en mots (légère, modérée, dure, très dure), jamais par nom de séance
   (un nom change d'une semaine à l'autre) ni en note /10 (Gildas : des mots, jamais de ratio).
   « Plus dure que prévu » = le mot ressenti est au-dessus du mot prévu. */
const WORD_ORDER: DifficultyWord[] = ["légère", "modérée", "dure", "très dure"];
const wordIdx = (n: number) => WORD_ORDER.indexOf(qualitativeDifficulty(n));
function biais(joined: Joined[]): BilanSlide | null {
  const groups = new Map<DifficultyWord, Joined[]>();
  for (const j of joined) { const k = qualitativeDifficulty(j.s.target_difficulty!); groups.set(k, [...(groups.get(k) ?? []), j]); }
  const harderWord = (j: Joined) => wordIdx(j.s.rpe!) > wordIdx(j.s.target_difficulty!);
  let best: { planned: DifficultyWord; js: Joined[]; share: number } | null = null;
  let accurate: { planned: DifficultyWord; ok: number; total: number } | null = null;
  for (const [planned, js] of Array.from(groups.entries())) {
    if (planned === "très dure") continue;
    const share = js.filter(harderWord).length / js.length;
    if (js.length >= 5 && share >= 0.6 && (!best || share > best.share)) best = { planned, js, share };
    const ok = js.filter(j => wordIdx(j.s.rpe!) === wordIdx(j.s.target_difficulty!)).length;
    if (js.length >= 8 && ok / js.length >= 0.8 && (!accurate || js.length > accurate.total)) accurate = { planned, ok, total: js.length };
  }
  if (!best) return null;
  const felt = WORD_ORDER[Math.min(3, WORD_ORDER.indexOf(best.planned) + 1)];
  const pts = best.js.slice(-9).map(j => ({ label: `${Number(j.s.date.slice(8))}/${Number(j.s.date.slice(5, 7))}`, planned: j.s.target_difficulty!, felt: j.s.rpe! }));
  if (accurate && accurate.planned === best.planned) accurate = null;
  return { kind: "biais", planned: best.planned, feltWord: felt, harder: best.js.filter(harderWord).length, total: best.js.length, points: pts, accurate };
}

function fatigue(checkins: BilanCheckin[], sessions: BilanSession[]): BilanSlide | null {
  const byDate = new Map(checkins.map(c => [c.date, c]));
  const soirees = checkins.filter(isSoiree);
  if (soirees.length < 3) return null;
  const normal = checkins.filter(c => !(c.behaviors ?? []).some(b => SOIREE_WIDE.has(b)));
  if (normal.length < 10) return null;
  const normScore = mean(normal.map(c => felt(c)));
  const nextScore = mean(soirees.map(c => felt(c)));
  const after = soirees.map(c => byDate.get(addDays(c.date, 1))).filter((c): c is BilanCheckin => !!c && !isSoiree(c));
  const afterScore = after.length >= 3 ? mean(after.map(c => felt(c))) : null;
  const sh = soirees.filter(c => c.device_hrv_ms), nh = normal.filter(c => c.device_hrv_ms);
  const hrv = sh.length >= 3 && nh.length >= 10 ? { norm: mean(nh.map(c => c.device_hrv_ms!)), next: mean(sh.map(c => c.device_hrv_ms!)) } : null;
  const nextAfter = (rpeOk: (r: number) => boolean) => sessions
    .filter(s => s.rpe !== null && rpeOk(s.rpe))
    .map(s => byDate.get(addDays(s.date, 1)))
    .filter((c): c is BilanCheckin => !!c && !(c.behaviors ?? []).some(b => SOIREE_WIDE.has(b)))
    .map(felt);
  const hardS = nextAfter(r => r >= 8), easyS = nextAfter(r => r < 8);
  const hard = hardS.length >= 5 && easyS.length >= 5 ? { easy: mean(easyS), hard: mean(hardS) } : null;
  if (normScore - nextScore < 5) return null;
  return { kind: "fatigue", soirees: soirees.length, normScore, nextScore, afterScore, hrv, hard };
}

/* 2026-11-03 (Gildas : « on est censé utiliser tout ce qu'on peut ») : tabac, voyage et coucher tardif
   mesurés aussi. Seules les soirées (alcool, sortie) sont retirées du calcul : elles ont leur écran. */
function leviers(checkins: BilanCheckin[]): BilanSlide | null {
  const days = checkins.filter(c => !(c.behaviors ?? []).some(b => SOIREE.has(b)));
  const keys = ["stretching", "screen_late", "walk", "hydration", "reading", "meditation", "cold_shower", "caffeine_late", "heavy_meal", "tobacco", "travel", "late_sleep"];
  const LABEL: Record<string, [string, boolean]> = {
    stretching: ["Stretching le soir", true], screen_late: ["Écran tard", false], walk: ["Marche détente", true],
    hydration: ["Bonne hydratation", true], reading: ["Lecture", true], meditation: ["Méditation", true],
    cold_shower: ["Douche froide", true], caffeine_late: ["Caféine tard", false], heavy_meal: ["Repas lourd", false],
    tobacco: ["Tabac", false], travel: ["Voyage", false], late_sleep: ["Coucher tardif", false],
  };
  const withSleep = days.filter(c => c.device_sleep_minutes && c.device_sleep_minutes > 120);
  const useSleep = withSleep.length >= 20;
  const pool = useSleep ? withSleep : days;
  const val = (c: BilanCheckin) => useSleep ? c.device_sleep_minutes! : felt(c);
  const rows: { key: string; label: string; with: string; without: string; delta: string; positive: boolean; d: number }[] = [];
  for (const k of keys) {
    const w = pool.filter(c => (c.behaviors ?? []).includes(k)), wo = pool.filter(c => !(c.behaviors ?? []).includes(k));
    if (w.length < 5 || wo.length < 5) continue;
    const d = mean(w.map(val)) - mean(wo.map(val));
    const fmt = (x: number) => useSleep ? hm(x) : String(Math.round(x));
    const delta = useSleep ? `${d >= 0 ? "+" : "−"}${Math.round(Math.abs(d))} min` : `${d >= 0 ? "+" : "−"}${Math.round(Math.abs(d))} pts`;
    /* 2026-11-03 : une habitude positive tombée sur de moins bonnes nuits (ou l'inverse) donnait
       « Méditation te coûte 12 min de nuit » : contre-intuitif et sans doute du hasard, on ne l'affiche pas. */
    if ((d > 0) !== LABEL[k][1]) continue;
    rows.push({ key: k, label: LABEL[k][0], with: fmt(mean(w.map(val))), without: fmt(mean(wo.map(val))), delta, positive: d > 0, d });
  }
  const strong = rows.filter(r => Math.abs(r.d) >= (useSleep ? 10 : 3));
  if (!strong.length) return null;
  strong.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  // Le contraste « écran tard : presque rien » est gardé s'il existe : c'est lui qui rend le levier crédible.
  const screen = rows.find(r => r.key === "screen_late" && !strong.includes(r));
  const shown = [...strong.slice(0, 2), ...(screen && strong.length < 3 ? [screen] : [])].map(({ d: _d, ...r }) => r);
  return { kind: "leviers", rows: shown, unit: useSleep ? "sleep" : "score" };
}

/* ── Nouveaux écrans (2026-11-03, POC GSXeRzonoyn2UdnD46L9ML) ─────────────────────────────────── */
const WEEKDAYS = ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const WEEKDAYS_PL = ["lundis", "mardis", "mercredis", "jeudis", "vendredis", "samedis", "dimanches"];
const dow = (iso: string) => (new Date(iso + "T12:00:00").getDay() + 6) % 7;
const harderThanPlanned = (s: BilanSession) => wordIdx(s.rpe!) > wordIdx(s.target_difficulty!);

/* « Pas envie » : les matins à motivation basse (basse ou moins), séparés selon l'état physique. La
   tête seule ne dit rien de la séance ; la tête ET le corps, si. */
function envie(joined: Joined[]): BilanSlide | null {
  const low = joined.filter(j => j.c && j.c.motivation <= 4);
  const ok = low.filter(j => j.c!.recovery >= 6), tired = low.filter(j => j.c!.recovery <= 5);
  if (ok.length < 5) return null;
  return {
    kind: "envie",
    ok: { part: ok.filter(j => !harderThanPlanned(j.s)).length, total: ok.length },
    tired: tired.length >= 3 ? { part: tired.filter(j => harderThanPlanned(j.s)).length, total: tired.length } : null,
  };
}

/* Délai de récupération par type de séance : après une séance ressentie très dure, la forme ressentie
   des jours suivants (hors lendemains de soirée) jusqu'à revenir dans la norme. ≥ 5 cas. Un creux ne
   compte qu'à 5 points sous la norme ou plus (2026-11-03 : à 3 points, 67 « en dessous » puis 68
   « revenu » sur 5 séances, un écart d'un point qui faisait basculer le verdict). */
const RECUP_DIP = 5;
function recupDays(sessions: BilanSession[], checkins: BilanCheckin[]) {
  const byDate = new Map(checkins.map(c => [c.date, c]));
  const calm = checkins.filter(c => !(c.behaviors ?? []).some(b => SOIREE_WIDE.has(b)));
  if (calm.length < 10) return null;
  const norm = mean(calm.map(felt));
  const by = new Map<SessionFamily, string[]>();
  for (const s of sessions) {
    if (s.rpe === null || wordIdx(s.rpe) < 3) continue;
    const t = sessionTypes(s.notes); const f = t.group ?? t.quality;
    if (f) by.set(f, [...(by.get(f) ?? []), s.date]);
  }
  const fams: { family: SessionFamily; noun: string; days: number; steps: { label: string; felt: number; back: boolean }[]; n: number }[] = [];
  for (const [family, dates] of Array.from(by.entries())) {
    const steps: { label: string; felt: number; back: boolean }[] = [];
    let n = 0;
    for (let k = 1; k <= 3; k++) {
      const v = dates.map(d => byDate.get(addDays(d, k))).filter((c): c is BilanCheckin => !!c && !(c.behaviors ?? []).some(b => SOIREE_WIDE.has(b))).map(felt);
      if (k === 1) n = v.length;
      if (v.length < 5) break;
      const back = mean(v) > norm - RECUP_DIP;
      steps.push({ label: k === 1 ? "Le lendemain" : `${k} jours après`, felt: mean(v), back });
      if (back) break;
    }
    if (!steps.length || n < 5) continue;
    const last = steps[steps.length - 1];
    fams.push({ family, noun: familyNoun(family), days: last.back ? steps.length : 4, steps, n });
  }
  return { norm, fams: fams.sort((a, b) => b.n - a.n) };
}
function recup(sessions: BilanSession[], checkins: BilanCheckin[]): BilanSlide | null {
  const r = recupDays(sessions, checkins);
  if (!r || !r.fams.length) return null;
  return { kind: "recup", norm: r.norm, families: r.fams.slice(0, 2).map(({ family: _f, ...x }) => x) };
}

/* Tes rythmes : la forme ressentie par jour de la semaine (≥ 3 matins chaque jour, ≥ 28 en tout) et
   l'effet de deux mauvaises nuits d'affilée sur la séance (≥ 4 cas de chaque côté). */
function weekdayProfile(checkins: BilanCheckin[]) {
  if (checkins.length < 28) return null;
  const by: number[][] = WEEKDAYS.map(() => []);
  for (const c of checkins) by[dow(c.date)].push(felt(c));
  if (by.some(v => v.length < 3)) return null;
  const means = by.map(mean), all = mean(checkins.map(felt));
  const w = means.indexOf(Math.min(...means));
  if (means[w] > all - 5) return { means, worst: null as number | null, all };
  return { means, worst: w as number | null, all };
}
function rythmes(joined: Joined[], checkins: BilanCheckin[]): BilanSlide | null {
  const wp = weekdayProfile(checkins);
  const byDate = new Map(checkins.map(c => [c.date, c]));
  const lowNight = (c: BilanCheckin | undefined) => !!c && c.sleep <= 5;
  const one = joined.filter(j => lowNight(j.c) && byDate.get(addDays(j.s.date, -1)) && !lowNight(byDate.get(addDays(j.s.date, -1))));
  const two = joined.filter(j => lowNight(j.c) && lowNight(byDate.get(addDays(j.s.date, -1))));
  let nights: { one: { part: number; total: number }; two: { part: number; total: number } } | null = null;
  if (one.length >= 4 && two.length >= 4) {
    const o = { part: one.filter(j => harderThanPlanned(j.s)).length, total: one.length }, t = { part: two.filter(j => harderThanPlanned(j.s)).length, total: two.length };
    if (t.part / t.total - o.part / o.total >= 0.25) nights = { one: o, two: t };
  }
  const worst = wp?.worst ?? null;
  if (worst === null && !nights) return null;
  let next: string | null = null, soireeShare = 0, days: Bar[] | null = null;
  if (wp && worst !== null) {
    const n = (worst + 1) % 7;
    if (wp.means[n] >= wp.all) next = WEEKDAYS[n];
    const onDay = checkins.filter(c => dow(c.date) === worst);
    soireeShare = onDay.filter(isSoiree).length / onDay.length;
    days = wp.means.map((m, i) => ({ label: WEEKDAYS[i].slice(0, 3).replace(/^./, x => x.toUpperCase()), value: m, display: String(Math.round(m)), highlight: i === worst }));
  }
  return { kind: "rythmes", days, worst: worst === null ? null : WEEKDAYS_PL[worst], next, soireeShare, nights };
}

/* La semaine qui vient : les séances prévues des 7 prochains jours, relues avec ce que le bilan a appris
   (jour faible, soirée habituelle, deux séances dures du même type trop rapprochées). L'écran n'existe
   que s'il signale au moins une séance : chaque signal renvoie à un écran du bilan. */
function prochaine(upcoming: BilanUpcoming[], sessions: BilanSession[], checkins: BilanCheckin[], today: string): BilanSlide | null {
  const ups = upcoming.filter(u => u.date > today && u.date <= addDays(today, 7) && u.target_difficulty).sort((a, b) => a.date.localeCompare(b.date));
  if (!ups.length) return null;
  const wp = weekdayProfile(checkins);
  const soireeDay = WEEKDAYS.map((_, d) => { const on = checkins.filter(c => dow(c.date) === d); return on.length >= 3 && on.filter(isSoiree).length / on.length >= 0.4; });
  const rec = recupDays(sessions, checkins);
  const daysFor = new Map((rec?.fams ?? []).map(f => [f.family, f.days]));
  const hard = (u: BilanUpcoming) => wordIdx(u.target_difficulty!) >= 2;
  const famOf = (u: BilanUpcoming) => { const t = sessionTypes(u.notes ?? null); return t.group ?? t.quality; };
  const rows = ups.slice(0, 6).map(u => {
    const d = dow(u.date);
    let flag: string | null = null;
    if (hard(u)) {
      const f = famOf(u), need = f ? daysFor.get(f) : undefined;
      const prev = need && need > 1 ? ups.find(p => p !== u && p.date < u.date && hard(p) && famOf(p) === f && daysBetween(p.date, u.date) < need) : undefined;
      if (prev) flag = `Trop près de ta séance de ${familyNoun(f!)} de ${WEEKDAYS[dow(prev.date)]} : il te faut ${need} jours`;
      else if (soireeDay[d]) flag = "Souvent le lendemain d'une soirée (alcool ou sortie)";
      else if (wp?.worst === d) flag = wp.means[(d + 1) % 7] >= wp.all ? `Tes ${WEEKDAYS_PL[d]} sont bas : la passer au ${WEEKDAYS[(d + 1) % 7]} ?` : `Tes ${WEEKDAYS_PL[d]} sont tes pires jours`;
    }
    return { date: u.date, label: WEEKDAYS[d].replace(/^./, x => x.toUpperCase()), name: `${u.name ?? "Séance"} · ${qualitativeDifficulty(u.target_difficulty!)}`, flag };
  });
  if (!rows.some(r => r.flag)) return null;
  return { kind: "prochaine", rows };
}

function tendance(period: BilanPeriod, checkins: BilanCheckin[]): BilanSlide | null {
  if (period.kind === "week") return null;
  const start = period.kind === "month" ? (() => { const d = new Date(period.start + "T12:00:00"); d.setMonth(d.getMonth() - 1); return d.toISOString().slice(0, 10); })() : period.start;
  const by = new Map<string, BilanCheckin[]>();
  for (const c of checkins) if (c.date >= start && c.date <= period.end) by.set(c.date.slice(0, 7), [...(by.get(c.date.slice(0, 7)) ?? []), c]);
  const keys = Array.from(by.keys()).sort().filter(k => by.get(k)!.length >= 8);
  if (keys.length < 2) return null;
  const months: Bar[] = keys.map(k => ({ label: MONTHS[Number(k.slice(5)) - 1], value: Math.round(mean(by.get(k)!.map(c => felt(c)))), display: String(Math.round(mean(by.get(k)!.map(c => felt(c))))) }));
  const last = months[months.length - 1].value, peak = Math.max(...months.slice(0, -1).map(m => m.value)), prev = months[months.length - 2].value;
  const direction = last <= Math.min(peak, prev + 2) - 4 ? "down" : last >= prev + 4 ? "up" : "stable";
  let lateNights: Bar[] | null = keys.map(k => { const n = by.get(k)!.filter(c => c.bedtime === "00to01" || c.bedtime === "after01" || (c.behaviors ?? []).includes("late_sleep")).length; return { label: MONTHS[Number(k.slice(5)) - 1], value: n, display: String(n) }; });
  const lateFirst = lateNights[0].value, lateLast = lateNights[lateNights.length - 1].value;
  if (!(direction === "down" && lateLast >= lateFirst + 3)) lateNights = null;
  if (lateNights) lateNights[lateNights.length - 1].highlight = true;
  months[months.length - 1].highlight = true;
  return { kind: "tendance", months, lateNights, direction };
}

function tests(period: BilanPeriod, rows: BilanTest[]): BilanSlide | null {
  const inP = rows.filter(r => r.date >= period.start && r.date <= period.end);
  const by = new Map<string, BilanTest[]>();
  for (const r of inP) by.set(r.name, [...(by.get(r.name) ?? []), r]);
  const prog: { name: string; unit: string; pts: BilanTest[]; pct: number }[] = [];
  for (const [name, rs] of Array.from(by.entries())) {
    if (rs.length < 2) continue;
    const sorted = [...rs].sort((a, b) => a.date.localeCompare(b.date));
    const first = sorted[0].value, last = sorted[sorted.length - 1].value;
    if (!first) continue;
    const lower = rs[0].unit === "s" || rs[0].unit === "min";
    const pct = Math.round(((lower ? first - last : last - first) / first) * 100);
    prog.push({ name, unit: rs[0].unit, pts: sorted, pct });
  }
  const good = prog.filter(p => p.pct > 0).sort((a, b) => b.pct - a.pct);
  if (!good.length) return null;
  const fmt = (v: number, u: string) => u === "s" && v < 1 ? `${Math.round(v * 1000)} ms` : u === "m" && v < 2 ? `${(v * 100).toFixed(1).replace(".", ",")} cm` : `${String(Math.round(v * 10) / 10).replace(".", ",")} ${u}`;
  const m = good[0];
  return {
    kind: "tests",
    main: { name: m.name, unit: m.unit, points: m.pts.map(p => ({ date: p.date, value: p.value })), pct: m.pct },
    others: good.slice(1, 3).map(p => ({ name: p.name, from: fmt(p.pts[0].value, p.unit), to: fmt(p.pts[p.pts.length - 1].value, p.unit), pct: p.pct })),
  };
}

/* Ce matin (2026-11-03) : chaque réponse du point forme nettement hors de sa norme (≥ 1 écart type et
   ≥ 2 points, sur ses 60 derniers matins, ≥ 10) et chaque comportement coché font remonter leur écran.
   Ordre : réponses (la plus éloignée d'abord), puis comportements négatifs, puis positifs. Un
   comportement coché plus d'un matin sur trois est une habitude : il ne remonte pas. */
const DIM_SLIDE: Record<"sleep" | "stress" | "recovery" | "motivation", { kind: BaseSlide["kind"]; chip: string }> = {
  sleep: { kind: "rythmes", chip: "mal dormi" }, stress: { kind: "predit", chip: "tendu" },
  recovery: { kind: "recup", chip: "corps lourd" }, motivation: { kind: "envie", chip: "pas envie" },
};
const NEG_LEVER: Record<string, string> = { tobacco: "tabac", late_sleep: "couché tard", travel: "voyage", screen_late: "écran tard", caffeine_late: "caféine tard", heavy_meal: "repas lourd" };
const POS_LEVER: Record<string, string> = { stretching: "stretching", walk: "marche", reading: "lecture", meditation: "méditation", cold_shower: "douche froide", hydration: "bien hydraté" };
export type MorningSignal = { kind: BaseSlide["kind"]; chip: string; key?: string; dev?: number };
export function morningSignals(checkins: BilanCheckin[], today: string): MorningSignal[] {
  const c = checkins.find(x => x.date === today);
  if (!c) return [];
  const out: MorningSignal[] = [];
  const past = checkins.filter(x => x.date < today).sort((a, b) => b.date.localeCompare(a.date)).slice(0, 60);
  if (past.length >= 10) {
    const dims: { d: keyof typeof DIM_SLIDE; bad: (v: number) => number }[] = [
      { d: "sleep", bad: v => -v }, { d: "stress", bad: v => v }, { d: "recovery", bad: v => -v }, { d: "motivation", bad: v => -v },
    ];
    for (const { d, bad } of dims) {
      const vs = past.map(x => x[d]), m = mean(vs), sd = Math.sqrt(mean(vs.map(v => (v - m) ** 2)));
      const gap = bad(c[d]) - bad(m);
      if (gap >= 2 && gap >= sd) out.push({ kind: DIM_SLIDE[d].kind, chip: DIM_SLIDE[d].chip, dev: gap / (sd || 1) });
    }
    out.sort((a, b) => (b.dev ?? 0) - (a.dev ?? 0));
  }
  /* Une habitude n'est pas une nouvelle : un comportement coché plus d'un matin sur trois (sur ses 60
     derniers) ne remonte pas. Rejeu 03/11 sur Gildas : « écran tard » coché 66 matins sur 120, il
     serait passé en tête 52 fois. */
  const habit = (b: string) => past.length >= 10 && past.filter(x => (x.behaviors ?? []).includes(b)).length / past.length > 1 / 3;
  const bs = (c.behaviors ?? []).filter(b => !habit(b));
  if (bs.some(b => SOIREE.has(b))) out.push({ kind: "fatigue", chip: "soirée" });
  for (const b of bs) if (NEG_LEVER[b]) out.push({ kind: "leviers", chip: NEG_LEVER[b], key: b });
  if (bs.includes("late_sleep")) out.push({ kind: "rythmes", chip: "couché tard" });
  for (const b of bs) if (POS_LEVER[b]) out.push({ kind: "leviers", chip: POS_LEVER[b], key: b });
  return out;
}
/* Fait remonter les écrans de ce matin en tête, chacun une seule fois ; pour les leviers, la ligne du
   comportement coché passe en premier (elle porte le grand chiffre). Un signal sans écran est ignoré. */
function bringForward(learned: BilanSlide[], signals: MorningSignal[]): BilanSlide[] {
  const front: BilanSlide[] = [];
  for (const sig of signals) {
    const i = learned.findIndex(x => x.kind === sig.kind);
    if (i < 0 || front.includes(learned[i])) continue;
    let sl = learned[i];
    if (sl.kind === "leviers") {
      const r = sl.rows.findIndex(x => x.key === sig.key);
      if (r < 0) continue;
      sl = { ...sl, rows: [sl.rows[r], ...sl.rows.filter((_, j) => j !== r)] };
    }
    if (sl.kind === "rythmes" && !sl.nights) continue;
    if (sl.kind === "predit" && sl.lead?.dim !== "stress") continue;
    front.push({ ...sl, today: { chip: sig.chip, key: sig.key } });
    learned.splice(i, 1, front[front.length - 1]);
  }
  return [...front, ...learned.filter(x => !front.includes(x))];
}

export function computeBilan(input: {
  period: BilanPeriod; today: string; signupAt: string;
  sessions: BilanSession[]; checkins: BilanCheckin[]; tests: BilanTest[];
  currentShift?: number; currentShiftHigh?: number; recalEvents?: RecalEvent[]; upcoming?: BilanUpcoming[];
}): Bilan {
  const { period, today, signupAt } = input;
  const sessions = input.sessions.filter(s => s.done && s.rpe !== null && !isSynthetic(s, signupAt) && s.date <= period.end);
  const checkins = input.checkins.filter(c => !isSynthetic(c, signupAt) && c.date <= period.end);
  const byDate = new Map(checkins.map(c => [c.date, c]));
  const joined: Joined[] = [...sessions].sort((x, y) => x.date.localeCompare(y.date)).filter(s => s.target_difficulty).map(s => ({ s, c: byDate.get(s.date), gap: s.rpe! - s.target_difficulty! }));

  const periodSlides = [regularite(period, sessions, checkins, today), charge(period, sessions, today), fitness(period, sessions, today)];
  const rows = replay(sessions, checkins);
  const shift = input.currentShift ?? 0, shiftHigh = input.currentShiftHigh ?? 0;
  const learned = [conseils(rows, shift, shiftHigh, input.recalEvents ?? []), ressenti(checkins), predit(sessions, checkins), biais(joined), fatigue(checkins, sessions), envie(joined), recup(sessions, checkins), rythmes(joined, checkins), suivre(rows, checkins, shift), leviers(checkins)].filter((x): x is BilanSlide => !!x);
  // « La semaine qui vient » : toujours relative à aujourd'hui, quel que soit le bilan ouvert (le bilan de
  // la semaine passée se termine naturellement sur la suivante).
  const learnedSorted = period.end >= today && period.start <= today ? bringForward(learned, morningSignals(checkins, today)) : learned;
  const late = [tendance(period, checkins), tests(period, input.tests), prochaine(input.upcoming ?? [], sessions, checkins, today)];
  /* 04/12 (Gildas) : « ce qui t'aide / te freine » a quitté l'onglet Objectifs pour le bilan ; la semaine garde
     donc toujours « Tes leviers » quand il a assez de données, en plus de ses 2 écrans appris. */
  const weekLearned = period.kind === "week" ? [...learnedSorted.filter(s => s.kind !== "leviers").slice(0, 2), ...learnedSorted.filter(s => s.kind === "leviers")] : learnedSorted;
  const slides = [...periodSlides, ...weekLearned, ...late].filter((x): x is BilanSlide => !!x);

  const kpis: { value: string; label: string }[] = [];
  for (const s of slides) {
    if (s.kind === "regularite") kpis.push({ value: String(s.sessions), label: s.noGap ? "séances, zéro semaine sautée" : "séances" });
    if (s.kind === "charge") kpis.push({ value: `${s.pctInZone} %`, label: "des jours en zone de charge" });
    if (s.kind === "tests") kpis.push({ value: `+${s.main.pct} %`, label: s.main.name });
    if (s.kind === "ressenti" && s.crashes >= 3) kpis.push({ value: `${s.crashesSeen} / ${s.crashes}`, label: "chutes de VFC vues par le point forme" });
  }
  const f = slides.find(s => s.kind === "fatigue");
  const line = f && f.kind === "fatigue" && f.afterScore !== null && f.normScore - f.afterScore < 5 ? "Une soirée (alcool ou sortie) se paie le lendemain, pas plus." : null;
  if (slides.length >= 2) slides.push({ kind: "partage", kpis: kpis.slice(0, 4), line });

  const fmtD = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
  const title = period.kind === "week" ? `Semaine du ${fmtD(period.start)}` : period.kind === "month" ? (MONTHS[Number(period.start.slice(5, 7)) - 1].replace(".", "") + " " + period.start.slice(0, 4)) : `Depuis le ${fmtD(period.start)}`;
  return { period, slides, title };
}
