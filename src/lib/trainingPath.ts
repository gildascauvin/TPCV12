/* Parcours de progression (P4, 28/11/2026, POC JXgk v60) : « Ta progression » dans l'onglet Objectifs.
   Un seul parcours, fait une fois, qui apprend à bien s'entraîner : un chapitre par principe de
   l'entraînement. Chaque étape se valide la 1re fois qu'elle est accomplie, avec les vraies données ;
   elle est facultative et rattrapable. Médaille = « l'essentiel » du chapitre (`req` étapes, jamais
   besoin d'une étape Elite). Chapitre en cours = le 1er sans médaille. Une étape d'un chapitre futur
   faite en avance est validée (« déjà fait »).
   Pur : aucune lecture en base ici (voir trainingPathServer.ts). */

import { computeStreak, type StreakDayInput } from "@/lib/streak";
import { judgeSession, type JudgedSession } from "@/lib/adviceJudge";
import { sessionLoad, acwrSeries, type LoadPoint } from "@/lib/trainingLoad";
import { computeWellnessBaselineSeries, Z_SWC } from "@/lib/wellnessBaseline";
import { familiesIn } from "@/lib/movementFamily";
import { lineServesMetric } from "@/lib/programServes";
import type { MetricKey } from "@/lib/testNorms";
import type { WellnessDaily } from "@/types";

/* Seuils validés avec Gildas (revue du 28/11) : surcharge = +15 % sur la semaine (seuil « stable » de
   trainingLoad), décharge = -30 % (préréglage « décharge » de chargeAdjust), zone = ACWR 0,8 à 1,3. */
export const SURCHARGE = 1.15, DECHARGE = 0.7, TAPER = 0.85, ZONE_LO = 0.8, ZONE_HI = 1.3, FAMILIES_MIN = 4;

export type PathSession = JudgedSession & { done: boolean; duration: number | null; name?: string | null };
export interface PathTest { metric: MetricKey | null; lowerIsBetter: boolean; date: string; value: number; testId: string }
export interface PathInput {
  since: string; today: string;
  checkins: string[];                       // dates des points forme complets (bedtime renseigné)
  wellness: WellnessDaily[];                // pour la norme de récupération
  sessions: PathSession[];
  objectiveMetrics: MetricKey[];            // objectifs de test suivis
  tests: PathTest[];
  paid: boolean;
  bilanOpenedAt: string | null;             // pas encore stocké en base : null tant que la colonne n'existe pas
}
export interface PathStep { key: string; icon: string; title: string; why: string; rule: string; elite?: boolean; done: boolean }
export interface PathChapter { key: string; title: string; principle: string; req: number; medal: string; photo: string; steps: PathStep[]; ok: number; won: boolean }
export interface PathState { chapters: PathChapter[]; current: number; medals: number }

const mondayOf = (iso: string) => { const d = new Date(`${iso}T12:00:00Z`); const k = (d.getUTCDay() + 6) % 7; d.setUTCDate(d.getUTCDate() - k); return d.toISOString().slice(0, 10); };
const addDays = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/* Charge par semaine civile (lundi), des semaines entières jusqu'à la semaine en cours incluse. */
function weeklyLoads(sessions: PathSession[], since: string, today: string): { monday: string; load: number; done: number }[] {
  const out: { monday: string; load: number; done: number }[] = [];
  const by = new Map<string, { load: number; done: number }>();
  for (const s of sessions) if (s.done) {
    const m = mondayOf(s.date), w = by.get(m) ?? { load: 0, done: 0 };
    w.load += sessionLoad({ rpe: s.rpe, duration: s.duration, done: s.done }); w.done += 1; by.set(m, w);
  }
  for (let m = mondayOf(since); m <= mondayOf(today); m = addDays(m, 7)) out.push({ monday: m, ...(by.get(m) ?? { load: 0, done: 0 }) });
  return out;
}

export function computePath(i: PathInput): PathState {
  const done = i.sessions.filter(s => s.done && s.date <= i.today);
  const weeks = weeklyLoads(i.sessions, i.since, i.today);

  /* Série : même calcul que la pastille 🔥 (streak.ts). */
  const byDate = new Map<string, StreakDayInput>();
  const day = (d: string) => { let x = byDate.get(d); if (!x) { x = { date: d, checkin: false, sessions: [] }; byDate.set(d, x); } return x; };
  for (const c of i.checkins) day(c).checkin = true;
  for (const s of i.sessions) if (s.date <= i.today) {
    const p = s.autoreg_proposal as { proposed?: string | null; date?: string } | null;
    day(s.date).sessions.push({ done: !!s.done, lowProposal: !!p && p.proposed === "low" && (!p.date || p.date === s.date) });
  }
  const streak = computeStreak(Array.from(byDate.values()), i.since, i.today);
  const runReached = (n: number) => { let run = 0; for (const d of streak.days) { if (d.validated) { if (++run >= n) return true; } else if (d.kind === "missed") run = 0; } return false; };

  const judged = done.map(s => judgeSession(s)).filter(Boolean) as NonNullable<ReturnType<typeof judgeSession>>[];
  const adjusted = done.some(s => s.autoreg_proposal || s.autoreg_decision);

  /* Reprendre après une pause : 7 jours sans séance, puis une 1re semaine moins chargée que celle d'avant la pause. */
  const doneDates = Array.from(new Set(done.map(s => s.date))).sort();
  let reprise = false;
  for (let k = 1; k < doneDates.length && !reprise; k++) {
    const gap = (Date.parse(doneDates[k]) - Date.parse(doneDates[k - 1])) / 86400000;
    if (gap < 8) continue;
    const before = done.filter(s => s.date > addDays(doneDates[k - 1], -7) && s.date <= doneDates[k - 1]).reduce((a, s) => a + sessionLoad(s), 0);
    const after = done.filter(s => s.date >= doneDates[k] && s.date < addDays(doneDates[k], 7)).reduce((a, s) => a + sessionLoad(s), 0);
    if (before > 0 && after > 0 && after < before) reprise = true;
  }

  /* Semaines (complètes, avant la semaine en cours) pour surcharge, décharge, régularité de bloc. */
  const full = weeks.filter(w => w.monday < mondayOf(i.today));
  let surcharge = false, decharge = false, weeks4 = false, run4 = 0;
  full.forEach((w, k) => {
    const prev = full[k - 1];
    if (prev && prev.load > 0 && w.load >= prev.load * SURCHARGE) surcharge = true;
    const prev3 = full.slice(Math.max(0, k - 3), k);
    const avg = prev3.length === 3 ? prev3.reduce((a, x) => a + x.load, 0) / 3 : 0;
    if (avg > 0 && w.done > 0 && w.load <= avg * DECHARGE) decharge = true;
    run4 = w.done > 0 ? run4 + 1 : 0; if (run4 >= 4) weeks4 = true;
  });

  /* Zone de charge : 14 jours d'affilée avec un ACWR entre 0,8 et 1,3. */
  const daily: LoadPoint[] = [];
  for (let d = i.since; d <= i.today; d = addDays(d, 1)) daily.push({ date: d, load: done.filter(s => s.date === d).reduce((a, s) => a + sessionLoad(s), 0) });
  let zone = false, zr = 0;
  for (const a of acwrSeries(daily)) { if (a.value !== null && a.value >= ZONE_LO && a.value <= ZONE_HI) { if (++zr >= 14) zone = true; } else zr = 0; }

  /* Spécificité : 3 semaines d'affilée avec au moins une séance qui travaille un objectif suivi. */
  const serves = (s: PathSession, m: MetricKey) => `${s.name ?? ""}\n${s.notes ?? ""}`.split("\n").some(l => l.trim() && lineServesMetric(m, l));
  let specific = false;
  for (const m of i.objectiveMetrics) {
    let run = 0;
    for (const w of full.concat(weeks.filter(w => w.monday === mondayOf(i.today)))) {
      const hit = done.some(s => mondayOf(s.date) === w.monday && serves(s, m));
      run = hit ? run + 1 : 0; if (run >= 3) { specific = true; break; }
    }
  }
  /* Variété : 4 familles de mouvements en 14 jours. */
  let variety = false;
  for (const s of done) {
    const win = done.filter(x => x.date <= s.date && x.date > addDays(s.date, -14));
    const fam = new Set<string>(); win.forEach(x => familiesIn(x.notes ?? "").forEach(f => fam.add(f)));
    if (fam.size >= FAMILIES_MIN) { variety = true; break; }
  }

  /* Récupération au-dessus de ta norme : 7 jours d'affilée avec la récupération au-dessus de ta moyenne. */
  let recovery = false;
  if (i.wellness.length >= 12) {
    const span = Math.min(180, Math.round((Date.parse(i.today) - Date.parse(i.since)) / 86400000) + 1);
    const series = computeWellnessBaselineSeries(i.wellness, span, new Date(`${i.today}T12:00:00Z`));
    let r = 0;
    for (const b of series) { const z = b?.hasEnoughHistory ? b.dimensions.recovery.z : null; if (z !== null && z >= Z_SWC) { if (++r >= 7) { recovery = true; break; } } else r = 0; }
  }

  /* Tests : affûtage (semaine avant un test moins chargée que les 3 d'avant) et 1er nouveau record. */
  const loadBetween = (a: string, b: string) => done.filter(s => s.date >= a && s.date < b).reduce((x, s) => x + sessionLoad(s), 0);
  const taper = i.tests.some(t => {
    const w = loadBetween(addDays(t.date, -7), t.date), prev = loadBetween(addDays(t.date, -28), addDays(t.date, -7)) / 3;
    return prev > 0 && w > 0 && w <= prev * TAPER;
  });
  const byTest = new Map<string, PathTest[]>();
  for (const t of i.tests) byTest.set(t.testId, [...(byTest.get(t.testId) ?? []), t]);
  let record = false;
  for (const arr of Array.from(byTest.values())) {
    const sorted = [...arr].sort((a, b) => a.date.localeCompare(b.date));
    for (let k = 1; k < sorted.length && !record; k++) {
      const prev = sorted.slice(0, k).map(x => x.value), best = sorted[k].lowerIsBetter ? Math.min(...prev) : Math.max(...prev);
      if (sorted[k].lowerIsBetter ? sorted[k].value < best : sorted[k].value > best) record = true;
    }
  }
  const hasObjectiveTest = i.objectiveMetrics.length > 0 && i.tests.some(t => t.metric && i.objectiveMetrics.includes(t.metric));

  const S = (key: string, icon: string, title: string, ok: boolean, why: string, rule: string, elite = false): PathStep => ({ key, icon, title, done: ok, why, rule, elite });
  const chapters: Omit<PathChapter, "ok" | "won">[] = [
    { key: "bases", title: "Les bases", principle: "Ton point de départ", req: 3, medal: "Ton point de départ", photo: "groupe", steps: [
      S("form", "📋", "1er point forme", i.checkins.length > 0, "Ta forme du jour règle ta séance : c'est la base de tout le reste.", "Faire un point forme."),
      S("adjust", "🎚️", "1re séance ajustée à ta forme", adjusted, "Même séance, autre forme : l'ajuster évite de forcer un mauvais jour.", "Faire une séance après un point forme."),
      S("objective", "📏", "1er objectif et son 1er test", hasObjectiveTest, "Sans mesure de départ, impossible de savoir si tu progresses.", "Suivre un objectif et renseigner une valeur."),
      S("elite", "⭐", "Débloquer tes analyses", i.paid, "Les analyses qui expliquent ta forme : ce qui pèse vraiment chez toi.", "Passer Elite.", true),
    ] },
    { key: "regularite", title: "La régularité", principle: "Principe de continuité", req: 2, medal: "Régulier", photo: "course", steps: [
      S("micro1", "🔥", "Ton 1er microcycle", runReached(7), "Une semaine entière de jours validés : le rythme fait plus que l'intensité.", "7 jours de série."),
      S("micro2", "📅", "2 microcycles enchaînés", runReached(14), "Les adaptations demandent des semaines, pas des séances isolées.", "14 jours de série."),
      S("reprise", "🔄", "Reprendre après une pause", reprise, "Après un arrêt, on perd vite : reprendre doucement évite la blessure.", "Une 1re semaine moins chargée après 7 jours sans séance."),
    ] },
    { key: "individualisation", title: "L'individualisation", principle: "Ta forme décide", req: 2, medal: "Tu écoutes ton corps", photo: "recuperation", steps: [
      S("light", "🌙", "Une séance allégée suivie quand il fallait", judged.some(j => j.proposed === "low" && j.follow.followed), "Les mauvais jours, alléger protège ta progression au lieu de la casser.", "Faire la séance allégée proposée."),
      S("push", "⚡", "Une séance poussée quand tu étais au top", judged.some(j => j.proposed === "high" && j.follow.followed), "Les bons jours, en faire un peu plus, c'est là que tu gagnes.", "Faire la séance renforcée proposée."),
      S("rpe", "🗣️", "5 ressentis notés en fin de séance", done.filter(s => s.rpe != null).length >= 5, "Ton ressenti calibre la suite : sans lui, l'app devine.", "5 ressentis saisis."),
    ] },
    { key: "surcharge", title: "La surcharge progressive", principle: "Charger pour progresser", req: 1, medal: "Tu sais charger", photo: "powerlifting", steps: [
      S("overload", "📈", "1re surcharge", surcharge, "Le corps ne s'adapte que si on lui en demande un peu plus.", "Une semaine plus chargée d'au moins 15 % que la précédente."),
      S("zone", "⚖️", "Rester dans ta zone de charge", zone, "Trop vite, c'est la blessure ; trop peu, rien ne bouge.", "14 jours dans ta zone de charge.", true),
    ] },
    { key: "specificite", title: "La spécificité et la variété", principle: "Les bons exercices", req: 2, medal: "Les bons exercices", photo: "halterophilie", steps: [
      S("specific", "🎯", "Travailler ton objectif", specific, "On progresse sur ce qu'on entraîne : ton objectif doit revenir chaque semaine.", "Une séance par semaine qui le travaille, 3 semaines."),
      S("variety", "🧭", "Varier tes mouvements", variety, "Squat, tirage, poussée, saut, course : varier évite la stagnation et l'usure.", "4 familles de mouvements en 2 semaines."),
    ] },
    { key: "recuperation", title: "La récupération", principle: "Surcompensation", req: 2, medal: "Tu sais souffler", photo: "etirements", steps: [
      S("deload", "🛌", "1re décharge respectée", decharge, "C'est pendant la récupération que le corps se reconstruit plus fort.", "Une semaine plus légère d'au moins 30 % que les 3 précédentes."),
      S("recovery", "😴", "Ta récupération au-dessus de ta norme", recovery, "Nuits, stress, journées : ta forme se joue aussi hors séance.", "7 jours de récupération au-dessus de ta moyenne."),
      S("bilan", "📊", "Ton 1er bilan", !!i.bilanOpenedAt, "Voir ce qui pèse vraiment chez toi.", "Ouvrir ton bilan.", true),
    ] },
    { key: "periodisation", title: "La périodisation", principle: "Construire un bloc", req: 1, medal: "Bloc construit", photo: "sprint", steps: [
      S("block", "🧱", "4 semaines enchaînées", weeks4, "Un bloc organise l'effort : monter, tenir, souffler.", "4 semaines avec au moins une séance chacune."),
      S("taper", "🎛️", "Un affûtage avant un test", taper, "Alléger avant un test permet d'arriver frais.", "Une semaine plus légère avant un test."),
    ] },
    { key: "record", title: "Le record", principle: "Mesurer pour savoir", req: 1, medal: "Ton 1er nouveau record", photo: "pliometrie", steps: [
      S("record", "🏁", "Ton 1er nouveau record", record, "Le seul juge : la valeur mesurée.", "Battre ta meilleure valeur sur un test."),
    ] },
  ];
  const withOk: PathChapter[] = chapters.map(c => { const ok = c.steps.filter(s => s.done).length; return { ...c, ok, won: ok >= c.req }; });
  const current = withOk.findIndex(c => !c.won);
  return { chapters: withOk, current: current === -1 ? withOk.length : current, medals: withOk.filter(c => c.won).length };
}
