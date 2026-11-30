import { format, addDays } from "date-fns";
import type { Profile, Session, WellnessDaily, CoachAthlete, CoachSession } from "@/types";
import type { MergedTest, TestResultRow } from "@/lib/testResults";
import { buildDailyTimeSeries, computeSignature, type AthleteSignature } from "@/lib/fatigueSignature";
import { computeWeekOverWeekTrend, type TrendCode, type TrendInput } from "@/lib/trainingLoad";
import { computeWellnessBaselineAt, computeWellnessBaselineSeries, type WellnessBaselineResult } from "@/lib/wellnessBaseline";
import { CONSEILS_HISTORY_DAYS } from "@/lib/conseilsData";
import { computePath, type PathState } from "@/lib/trainingPath";
import type { ObjectiveData, ObjectiveItem } from "@/lib/objectives";

/* Données fictives pour la sandbox non authentifiée (2026-08-19) — brief : "les programmes doivent
   utiliser des dates relatives à Today, toujours avoir une séance pertinente pour Today". Tout est
   calculé au moment du render (pas de dates figées en dur) à partir de `new Date()`, donc reste
   cohérent quel que soit le jour de consultation. Fonctions pures, zéro dépendance Supabase — la
   sandbox ne fait jamais de vraie écriture/lecture DB, voir useSandboxGate.ts. */

function dstr(base: Date, offset: number) {
  return format(addDays(base, offset), "yyyy-MM-dd");
}

/* Oscillation déterministe (pas de Math.random — reproductible entre renders serveur/client) pour
   un historique de récupération réaliste sans données inventées "au pif" à chaque jour.

   10 "gabarits" jour (score + comportements) qui cyclent sur l'historique — chaque comportement
   apparaît ~4x sur les 39 jours cyclés (offset -3 à -41), largement au-dessus du seuil minimal de
   computeBehaviorCorrelations() (≥2 jours avec ET ≥2 jours sans, voir conseilsData.ts) — sans quoi
   la carte "Impact comportements" reste vide (comportements vus une seule fois chacun dans la 1ère
   version de ce fichier, jamais assez pour calculer une corrélation). Score et comportement du même
   gabarit sont volontairement cohérents (comportements négatifs → score bas, positifs → score haut)
   pour que la corrélation calculée soit réellement lisible, pas juste présente. offset 0/-1/-2 restent
   fixes (42/50/58, voir CROSSFIT_TODAY) — c'est la tendance récente qui alimente l'AHA autorégulation,
   inchangée par cet enrichissement. */
const DAY_TEMPLATES: { score: number; behaviors: string[] }[] = [
  { score: 48, behaviors: ["late_sleep"] },
  { score: 82, behaviors: ["hydration"] },
  { score: 45, behaviors: ["social_out", "screen_late"] },
  { score: 75, behaviors: [] },
  { score: 88, behaviors: ["stretching", "meditation"] },
  { score: 52, behaviors: ["alcohol"] },
  { score: 70, behaviors: [] },
  { score: 85, behaviors: ["walk"] },
  { score: 50, behaviors: ["heavy_meal", "caffeine_late"] },
  { score: 78, behaviors: ["cold_shower"] },
];

function dayTemplateFor(offset: number) {
  return DAY_TEMPLATES[Math.abs(offset) % DAY_TEMPLATES.length];
}

function wellnessScoreFor(offset: number): number {
  if (offset === 0) return 42;   // aujourd'hui — volontairement bas, voir CROSSFIT_TODAY plus bas
  if (offset === -1) return 50;
  if (offset === -2) return 58;
  return dayTemplateFor(offset).score;
}

function behaviorsFor(offset: number): string[] {
  if (offset === 0) return ["late_sleep", "social_out"];
  if (offset === -1) return ["screen_late"];
  if (offset === -2) return [];
  return dayTemplateFor(offset).behaviors;
}

/* ============================= SPORTIF — 1 profil CrossFit ============================= */

const CROSSFIT_ARCHETYPES = [
  { name: "Force — Back squat", notes: "Back squat — 5×5@75%\nSoulevé de terre roumain — 4×8@60kg\nPlanche — 3×40s\nGainage latéral — 2×30s par côté", baseDiff: 7 },
  { name: "Conditioning — WOD", notes: "Wall balls — 3×15@9kg\nKettlebell swings — 3×20@24kg\nWOD — Metcon — AMRAP 20 min\nÉchauffement — 10 min", baseDiff: 8 },
  { name: "Haltérophilie — Technique", notes: "Épaulé-jeté — 6×2@70%\nArraché — 5×2@65%\nTirage nuque — 3×5@40kg", baseDiff: 6 },
  { name: "Gymnastics/Mixed — Skill", notes: "Muscle-up — 5×3\nThrusters lestés — 4×8@30kg\nAMRAP 12 min — burpees, kb swings, box jumps\nHandstand hold — 3×30s", baseDiff: 6 },
];

/* Aujourd'hui forcé — wellness 42 + séance dure (8) → computeAutoregSuggestion déclenche "Alléger"
   (⚠️ -15%, wellness<60 && diff>=7) dès l'ouverture, sans que le visiteur ait rien à renseigner.
   Plusieurs lignes avec de vrais tokens ajustables (kg, NxM, min) — pas juste une durée
   d'échauffement — pour que l'aperçu Alléger/Surcharger montre un vrai changement visible sur
   toute la séance, pas une seule ligne (retour direct de Gildas après test réel). */
const CROSSFIT_TODAY = {
  name: "WOD — Fran",
  notes: "Thrusters — 21-15-9 reps @ 42,5kg\nTractions lestées — 21-15-9 reps @ 12,5kg\nÉchauffement — 10 min",
  baseDiff: 8,
};

let sandboxIdCounter = 0;
function sid(prefix: string) { return `sandbox-${prefix}-${sandboxIdCounter++}`; }

export interface AthleteFixture {
  profile: Profile;
  todayStr: string;
  sessions: Session[];
  wellnessByDate: Record<string, WellnessDaily>;
}

export function buildAthleteFixture(now: Date = new Date()): AthleteFixture {
  sandboxIdCounter = 0;
  const todayStr = dstr(now, 0);
  const userId = "sandbox-athlete";

  const profile: Profile = {
    id: sid("profile"), user_id: userId, name: "Toi (démo)", sport: "CrossFit", objective: "performance",
    freq_target: 4, mode: "athlete", subscription_status: "free", stripe_customer_id: null,
    onboarding_done: true, invite_code: null, training_days: [1, 3, 5, 6], free_training_label: {},
    sexe: "homme", poids_kg: 78,
    created_at: new Date().toISOString(), updated_at: new Date().toISOString(),
  };

  const sessions: Session[] = [];
  const wellnessByDate: Record<string, WellnessDaily> = {};

  // Programme "varié" (-CONSEILS_HISTORY_DAYS à +21, 2026-09-24 — cran 90j ajouté au toggle),
  // séances Lun/Mer/Ven/Sam — 4 archétypes en rotation (Force/Conditioning/Haltéro/Gym), sauf
  // aujourd'hui, forcé sur CROSSFIT_TODAY (voir plus haut).
  for (let offset = -CONSEILS_HISTORY_DAYS; offset <= 21; offset++) {
    const date = addDays(now, offset);
    const dow = date.getDay(); // 0=dim..6=sam
    const isToday = offset === 0;
    const isTrainingDay = [1, 3, 5, 6].includes(dow);
    // "Toujours avoir une séance pertinente pour Today" (brief) — aujourd'hui ne doit jamais
    // dépendre du jour de la semaine, sinon la séance forcée CROSSFIT_TODAY (et donc l'AHA de
    // l'autorégulation) disparaît purement et simplement les jours où "aujourd'hui" tombe hors du
    // pattern Lun/Mer/Ven/Sam (bug réel trouvé en testant en direct, pas en relisant le code).
    if (!isTrainingDay && !isToday) continue;

    const dateStr = dstr(now, offset);
    const archetype = isToday ? CROSSFIT_TODAY : CROSSFIT_ARCHETYPES[Math.abs(offset) % CROSSFIT_ARCHETYPES.length];
    const done = offset < 0;

    sessions.push({
      id: sid("session"), user_id: userId, date: dateStr, name: archetype.name, notes: archetype.notes,
      duration: done ? 55 : null, rpe: done ? archetype.baseDiff : null, done,
      target_difficulty: archetype.baseDiff, created_at: new Date().toISOString(),
    });

    // Wellness fictif pour les jours passés + aujourd'hui uniquement (jamais de point forme futur,
    // même convention que le vrai produit).
    if (offset <= 0 && !wellnessByDate[dateStr]) {
      const score = wellnessScoreFor(offset);
      wellnessByDate[dateStr] = {
        id: sid("wellness"), user_id: userId, date: dateStr,
        sleep: score < 50 ? 3 : score < 70 ? 5 : 7, stress: score < 50 ? 7 : 4, recovery: score < 50 ? 3 : 6, motivation: score < 50 ? 4 : 7,
        base_score: score, score,
        behaviors: behaviorsFor(offset),
        bedtime: "23:30", created_at: new Date().toISOString(),
      };
    }
  }
  // Jours de repos sans séance : wellness quand même renseigné pour garder un historique continu
  // (nécessaire à computeConseilsData/computeSignature, qui attendent des lignes wellness_daily
  // même sans séance ce jour-là).
  for (let offset = -CONSEILS_HISTORY_DAYS; offset <= 0; offset++) {
    const dateStr = dstr(now, offset);
    if (wellnessByDate[dateStr]) continue;
    const score = wellnessScoreFor(offset);
    wellnessByDate[dateStr] = {
      id: sid("wellness"), user_id: userId, date: dateStr,
      sleep: 6, stress: 4, recovery: 6, motivation: 6, base_score: score, score,
      behaviors: behaviorsFor(offset), bedtime: "23:00", created_at: new Date().toISOString(),
    };
  }

  return { profile, todayStr, sessions, wellnessByDate };
}

/* Tests de performance factices (2026-09) — pour la sandbox uniquement : `TestsPanel` n'a aucun
   backend réel à interroger pour un visiteur non authentifié (voir `fixture` prop de TestsPanel).
   Couvre volontairement PLUSIEURS sports (haltéro, sprint, saut, endurance) — pas juste "CrossFit"
   (le sport officiel du profil sandbox) — pour que les chips de filtre par sport (TestsPanel.tsx)
   aient chacune des données à montrer : Haltérophilie, Athlétisme & vitesse (sprint + saut/RSI) et
   Endurance (5km/10km) donnent tous les trois de vrais repères forts/faibles, pas des cartes
   verrouillées vides. Valeurs choisies (pas au hasard) pour donner un profil "réaliste" avec un
   mélange volontaire de vert/rouge/amber sur les 3 familles — vérifié via testNorms.computeAllInsights
   avant d'être figées ici. */
export function buildTestFixture(now: Date = new Date()): { merged: MergedTest[]; results: TestResultRow[] } {
  const items: { name: string; unit: string; oldValue: number; newValue: number }[] = [
    { name: "Back Squat", unit: "kg", oldValue: 125, newValue: 130 },
    { name: "Front Squat", unit: "kg", oldValue: 100, newValue: 105 },
    { name: "Snatch", unit: "kg", oldValue: 72, newValue: 75 },
    { name: "Clean & Jerk", unit: "kg", oldValue: 90, newValue: 95 },
    { name: "Sprint 10m", unit: "s", oldValue: 1.75, newValue: 1.70 },
    { name: "Sprint 30m", unit: "s", oldValue: 4.42, newValue: 4.35 },
    { name: "CMJ", unit: "cm", oldValue: 36, newValue: 38 },
    { name: "Squat Jump", unit: "cm", oldValue: 33, newValue: 34 },
    { name: "Drop Jump (RSI)", unit: "m", oldValue: 0.33, newValue: 0.35 },
    { name: "Temps de contact (drop jump)", unit: "s", oldValue: 0.17, newValue: 0.16 },
    { name: "5 km", unit: "min", oldValue: 23.2, newValue: 22.5 },
    { name: "10 km", unit: "min", oldValue: 48.5, newValue: 47 },
    // Cardio (11/11/2026) : la ligne FC max montre les zones en bpm (cardioZones.ts).
    { name: "FC max", unit: "bpm", oldValue: 192, newValue: 192 },
    { name: "FC de repos", unit: "bpm", oldValue: 56, newValue: 54 },
  ];

  const merged: MergedTest[] = [];
  const results: TestResultRow[] = [];
  for (const item of items) {
    const testId = sid("test");
    merged.push({ name_key: item.name.trim().toLowerCase(), name: item.name, unit: item.unit, qualities: null, athleteTestId: testId });
    results.push({ id: sid("result"), test_id: testId, date: dstr(now, -28), value: item.oldValue, unit: item.unit, video_url: null });
    results.push({ id: sid("result"), test_id: testId, date: dstr(now, -3), value: item.newValue, unit: item.unit, video_url: null });
  }
  return { merged, results };
}

/* ============================= COACH — 5 sportifs, 5 sports ============================= */

interface AthleteSeed {
  name: string; sport: string; wellness: number; todayName: string; todayNotes: string; todayDiff: number;
  routineName: string; routineNotes: string; routineDiff: number;
  /** Aucune séance à partir d'aujourd'hui (état "rien de prévu"). */
  noUpcoming?: boolean;
}

// Wellness/difficulté du jour choisis pour garantir les 3 issues (Alléger/Maintenir/Surcharger),
// voir computeAutoregSuggestion (src/lib/autoregulation.ts) : wellness<60 && diff>=7 → alléger
// (severe si wellness<40) ; wellness>=80 && diff<=4 → surcharger ; sinon → plan cohérent.
const COACH_ATHLETE_SEEDS: AthleteSeed[] = [
  {
    name: "Léa Girard", sport: "Haltérophilie", wellness: 35,
    todayName: "Arraché — Bloc MRV", todayNotes: "Arraché — 5×3@85%\nTirage nuque — 4×5\nPlanche — 3×40s", todayDiff: 8,
    routineName: "Épaulé-jeté — Technique", routineNotes: "Épaulé-jeté — 5×3@70%\nSquat clavicule — 4×5", routineDiff: 6,
  },
  {
    name: "Karim Haddad", sport: "Sprint", wellness: 50,
    todayName: "Vitesse max — 6×80m", todayNotes: "Gammes techniques — 15 min\nSprint 6×80m (récup 3 min)\nPliométrie — 3×8 bonds", todayDiff: 7,
    routineName: "Renfo — Bas du corps", routineNotes: "Squat — 4×6\nFentes bulgares — 3×10\nPlanche — 3×40s", routineDiff: 5,
  },
  {
    name: "Sofia Renard", sport: "CrossFit", wellness: 85,
    todayName: "WOD léger — Skill", todayNotes: "Technique double-under — 10 min\nKettlebell swings — 3×15@16kg\nAMRAP 10 min — air squats, sit-ups", todayDiff: 3,
    routineName: "WOD — Metcon", routineNotes: "Wall balls — 3×15@9kg\nWOD — Metcon — AMRAP 20 min\nÉchauffement — 10 min", routineDiff: 7,
  },
  {
    // Sans séance à venir (2026-10-03) : montre l'état "rien de prévu" (pilule "Ajouter", carte du
    // jour vide) dans la sandbox. Son historique reste, pour les graphes.
    name: "Thomas Morel", sport: "Football", wellness: 65, noUpcoming: true,
    todayName: "Match amical", todayNotes: "Échauffement collectif — 15 min\nMatch amical — 90 min\nRetour au calme — 10 min", todayDiff: 6,
    routineName: "Séance technique", routineNotes: "Passes courtes — 20 min\nAteliers de finition — 20 min\nRondo — 15 min", routineDiff: 5,
  },
  {
    name: "Nora Lefebvre", sport: "Triathlon", wellness: 90,
    todayName: "Sortie vélo — Endurance", todayNotes: "Vélo Zone 2 — 60 min\nPlanche — 3×40s", todayDiff: 4,
    routineName: "Sortie course + natation", routineNotes: "Course à pied — 45 min\nNatation technique — 30 min", routineDiff: 6,
  },
];

export interface CoachFixture {
  coachName: string;
  todayStr: string;
  athletes: CoachAthlete[];
  sessionsByDate: Record<string, CoachSession[]>;
  /* 42 jours d'historique par sportif (sessions + wellness fictif variable, pas juste le score fixe
     du jour) — alimente buildAthleteSignatures() ci-dessous pour que /coach/athletes affiche de
     vrais graphes Charge/Récupération pour les 5 sportifs démo, comme côté sportif, plutôt que le
     "Forme non renseignée" par défaut réservé aux démo dans le vrai produit (demande explicite de
     Gildas — exception assumée à la convention normale user_id===null→signature "manual"). */
  sessionsHistoryByAthlete: Record<string, Session[]>;
  wellnessHistoryByAthlete: Record<string, WellnessDaily[]>;
}

// Même principe que wellnessScoreFor (profil sportif) mais paramétré par le score "aujourd'hui" de
// chaque sportif — oscillation déterministe convergeant vers ce score, jamais de Math.random.
/* Amplitude/centre recalibrés le 2026-09-27 (9 -> 24 d'amplitude, centre 75 -> 72) : depuis que la
   reco d'autorégulation se calcule sur l'écart à la norme personnelle (Z-score, voir
   computeAutoregSuggestion), la VARIANCE de cet historique synthétique détermine directement la
   largeur des paliers sur toutes les surfaces démo. Avec l'ancienne amplitude de 9 (écart-type ~6,5
   points de score), le z explosait : le slider 0-100 du simulateur /p/[id] ne laissait qu'environ 3
   points de "rien à ajuster" entre "alléger -2" et "surcharger +2", et un sportif démo à 55 affichait
   un score relatif de 5/100. Centre aligné sur la valeur par défaut du slider (72) pour que le
   simulateur démarre en "Équilibré" — c'est-à-dire sur "le plan tient", avant que l'utilisateur ne
   drague pour voir l'effet. Ne touche QUE de la donnée synthétique (sandbox, simulateurs, aperçus
   paywall, sportifs démo d'un coach) — aucun vrai sportif ne passe par ici. */
export function coachWellnessScoreFor(offset: number, todayScore: number): number {
  if (offset === 0) return todayScore;
  if (offset === -1) return Math.round((todayScore + 72) / 2);
  if (offset === -2) return Math.round((todayScore + 75) / 2);
  const wave = Math.round(72 + 24 * Math.sin(offset / 2.3));
  return Math.min(96, Math.max(24, wave));
}

/* Construit un historique wellness synthétique convergeant vers `todayScore` — même fonction
   d'oscillation (coachWellnessScoreFor) que TOUTES les surfaces démo/fictives de l'app (sandbox,
   sportifs démo réels d'un coach via /coach/athletes, désormais /coach et /coach/planning aussi,
   onboarding). Factorisée ici pour être la SEULE source de "quel historique construire pour un
   score démo donné" — élimine le risque qu'une surface calcule sa propre variante et diverge des
   autres pour le même score affiché. */
export function buildSyntheticWellnessHistory(todayScore: number, ownerId: string, days = CONSEILS_HISTORY_DAYS, anchor: Date = new Date()): WellnessDaily[] {
  const history: WellnessDaily[] = [];
  for (let offset = -days; offset <= 0; offset++) {
    const score = coachWellnessScoreFor(offset, todayScore);
    history.push({
      id: `synthetic-${ownerId}-${offset}`, user_id: ownerId, date: dstr(anchor, offset),
      sleep: score < 50 ? 3 : score < 70 ? 5 : 7, stress: score < 50 ? 7 : 4, recovery: score < 50 ? 3 : 6, motivation: score < 50 ? 4 : 7,
      base_score: score, score, behaviors: [], bedtime: "23:00", created_at: new Date().toISOString(),
    });
  }
  return history;
}

/* Baseline (Z-score, src/lib/wellnessBaseline.ts) pour un score démo "aujourd'hui" donné — construit
   l'historique synthétique ci-dessus puis appelle computeWellnessBaselineAt(), EXACTEMENT le même
   calcul que pour un vrai sportif (aucune formule séparée). Toute surface démo/fictive qui affiche
   un score/une zone doit passer par cette fonction plutôt que d'afficher `todayScore` en absolu — un
   seul calcul, jamais un texte "Fatigué/Équilibré/Frais" ou un chiffre inventé indépendamment. */
export function syntheticBaselineFor(todayScore: number, ownerId = "demo", anchor: Date = new Date()) {
  const history = buildSyntheticWellnessHistory(todayScore, ownerId, CONSEILS_HISTORY_DAYS, anchor);
  const todayStr = dstr(anchor, 0);
  const todayRow = history.find(w => w.date === todayStr);
  if (!todayRow) return null;
  return computeWellnessBaselineAt(history.filter(w => w.date < todayStr), todayRow);
}

export function buildCoachFixture(now: Date = new Date()): CoachFixture {
  sandboxIdCounter = 0;
  const coachId = "sandbox-coach";
  const todayStr = dstr(now, 0);

  const athletes: CoachAthlete[] = COACH_ATHLETE_SEEDS.map(seed => ({
    id: sid("athlete"), coach_id: coachId, name: seed.name, sport: seed.sport,
    wellness_score: seed.wellness, behaviors: [], wellnessFilledToday: true,
    user_id: null, invite_email: null, created_at: new Date().toISOString(),
  }));

  const sessionsByDate: Record<string, CoachSession[]> = {};
  const sessionsHistoryByAthlete: Record<string, Session[]> = {};
  const wellnessHistoryByAthlete: Record<string, WellnessDaily[]> = {};
  athletes.forEach(a => { sessionsHistoryByAthlete[a.id] = []; wellnessHistoryByAthlete[a.id] = []; });

  // -CONSEILS_HISTORY_DAYS (au lieu de -42, 2026-09-24 — cran 90j ajouté au toggle) :
  // computeSignature/buildDailyTimeSeries exigent au moins ~103 jours de recul pour que l'ACWR/Form
  // aient une valeur sur toute la fenêtre affichée la plus large (même contrainte que /conseils, voir
  // athletesData.ts). +14 inchangé (fenêtre de navigation future du planning).
  for (let offset = -CONSEILS_HISTORY_DAYS; offset <= 14; offset++) {
    const date = addDays(now, offset);
    const dow = date.getDay();
    const isToday = offset === 0;
    if (![1, 3, 5].includes(dow) && !isToday) continue; // Lun/Mer/Ven, + toujours aujourd'hui
    const dateStr = dstr(now, offset);
    const done = offset < 0;

    const daySessions = COACH_ATHLETE_SEEDS.map((seed, i) => (offset >= 0 && seed.noUpcoming ? null : {
      id: sid("csession"), coach_id: coachId, athlete_id: athletes[i].id, date: dateStr,
      name: isToday ? seed.todayName : seed.routineName,
      notes: isToday ? seed.todayNotes : seed.routineNotes,
      done, rpe: done ? (isToday ? seed.todayDiff : seed.routineDiff) : null,
      duration: done ? 55 : null,
      target_difficulty: isToday ? seed.todayDiff : seed.routineDiff,
      created_at: new Date().toISOString(),
    })).filter((x): x is NonNullable<typeof x> => x !== null);

    if (offset >= -14) sessionsByDate[dateStr] = daySessions;

    daySessions.forEach(s => {
      const athleteId = s.athlete_id;
      sessionsHistoryByAthlete[athleteId].push({
        id: s.id, user_id: athleteId, date: s.date, name: s.name, notes: s.notes,
        duration: s.duration, rpe: s.rpe, done: s.done, target_difficulty: s.target_difficulty,
        created_at: s.created_at,
      });
    });
  }

  athletes.forEach((a, i) => {
    const seed = COACH_ATHLETE_SEEDS[i];
    for (let offset = -CONSEILS_HISTORY_DAYS; offset <= 0; offset++) {
      const dateStr = dstr(now, offset);
      const score = coachWellnessScoreFor(offset, seed.wellness);
      wellnessHistoryByAthlete[a.id].push({
        id: sid("cwellness"), user_id: a.id, date: dateStr,
        sleep: score < 50 ? 3 : score < 70 ? 5 : 7, stress: score < 50 ? 7 : 4, recovery: score < 50 ? 3 : 6, motivation: score < 50 ? 4 : 7,
        base_score: score, score, behaviors: [], bedtime: "23:00", created_at: new Date().toISOString(),
      });
    }
  });

  return { coachName: "Toi (démo)", todayStr, athletes, sessionsByDate, sessionsHistoryByAthlete, wellnessHistoryByAthlete };
}

/* Construit signatures/tendances "ok" pour les 5 sportifs démo à partir de l'historique fictif
   ci-dessus — même calcul que getAthletesSignatures() (athletesData.ts) pour un vrai sportif, mais
   sans passer par Supabase (fonctions pures de fatigueSignature.ts/trainingLoad.ts réutilisées
   telles quelles, aucune logique dupliquée). `baselines`/`baselineSeries` (Z-score,
   src/lib/wellnessBaseline.ts) calculés sur le même historique fictif — sans eux, /coach/athletes
   retombait sur l'ancien libellé absolu (BONNE RÉCUP/RÉCUP FRAGILE) pour les 5 sportifs sandbox,
   divergeant du Fatigué/Équilibré/Frais affiché partout ailleurs pour le même genre de donnée. */
export function buildAthleteSignatures(fixture: CoachFixture, now: Date = new Date()): {
  signatures: Record<string, AthleteSignature>;
  trends: Record<string, TrendCode | null>;
  /* Input brut de la tendance — pour la carte décision unifiée (decisionCard.ts, 2026-09) côté
     Coach Control sandbox, qui a besoin de plus que le seul code pour produire son texte. */
  trendInputs: Record<string, TrendInput | null>;
  baselines: Record<string, WellnessBaselineResult | null>;
  baselineSeries: Record<string, (WellnessBaselineResult | null)[]>;
} {
  const signatures: Record<string, AthleteSignature> = {};
  const trends: Record<string, TrendCode | null> = {};
  const trendInputs: Record<string, TrendInput | null> = {};
  const baselines: Record<string, WellnessBaselineResult | null> = {};
  const baselineSeries: Record<string, (WellnessBaselineResult | null)[]> = {};

  for (const a of fixture.athletes) {
    const mySessions = fixture.sessionsHistoryByAthlete[a.id] ?? [];
    const myWellness = fixture.wellnessHistoryByAthlete[a.id] ?? [];
    const { code, input } = computeWeekOverWeekTrend(mySessions, myWellness, now);
    trends[a.id] = code;
    trendInputs[a.id] = input;
    const refWellness = myWellness.find(w => w.date === fixture.todayStr);
    const wellnessScore = refWellness?.score ?? refWellness?.base_score ?? 75;
    const series = buildDailyTimeSeries(mySessions, myWellness, CONSEILS_HISTORY_DAYS, now);
    const sig = computeSignature(mySessions, wellnessScore, 28, now);
    signatures[a.id] = { kind: "ok", series, sig };
    baselines[a.id] = refWellness
      ? computeWellnessBaselineAt(myWellness.filter(w => w.date < fixture.todayStr), refWellness)
      : null;
    baselineSeries[a.id] = computeWellnessBaselineSeries(myWellness, CONSEILS_HISTORY_DAYS, now);
  }

  return { signatures, trends, trendInputs, baselines, baselineSeries };
}

/* Onglet Objectifs en sandbox (24/11/2026) : 2 objectifs suivis depuis 4 semaines sur les tests factices
   (gain visible sur les cartes), séances données ou générées. Rien n'est écrit (ObjectivesHub persist=false). */
export function buildSandboxObjectives(fixture: { merged: MergedTest[]; results: TestResultRow[] }, sessions: { date: string; done: boolean; rpe: number | null; duration: number | null; name?: string | null; notes?: string | null }[] = [], now: Date = new Date()) {
  const start = dstr(now, -28);
  const tests = fixture.merged.map(m => ({ id: m.athleteTestId as string, name: m.name, name_key: m.name_key, unit: m.unit, qualities: m.qualities, owner_id: "sandbox" }));
  const sess = sessions.length ? sessions : Array.from({ length: 12 }, (_, i) => ({ date: dstr(now, -26 + i * 2), done: true, rpe: 7, duration: 60, name: i % 2 ? "Force jambes" : "Sprint et sauts", notes: i % 2 ? "Back squat 5×3\nFront squat 4×3" : "Sprint 10m ×6\nCMJ ×5" }));
  return {
    initial: [
      { id: "metric:backSquat", start, deadline: dstr(now, 28) },
      { id: "metric:squatJumpHeight", start, deadline: dstr(now, 42) },
    ],
    data: { tests, results: fixture.results, strengthReps: [], sessions: sess, wellness: [], freqTarget: 4 },
  };
}

/* Démo coach, onglet Objectifs vue Groupe (P4, 29/11/2026) : les tests de buildTestFixture déclinés par
   sportif (écart fixe par rang, le dernier n'a jamais fait le sprint), deux objectifs déjà suivis. */
export function buildGroupObjectivesDemo(athleteIds: string[], now: Date = new Date()) {
  const fx = buildTestFixture(now);
  const keep = ["Back Squat", "Sprint 10m", "CMJ", "5 km"];
  const tests = fx.merged.filter(m => keep.includes(m.name)).map(m => ({ key: m.name_key, name: m.name, unit: m.unit, id: m.athleteTestId as string }));
  const values: Record<string, Record<string, { first: number; last: number; lastDate: string; n: number }>> = {};
  athleteIds.forEach((aid, i) => {
    values[aid] = {};
    const k = 1 + (i % 2 ? -1 : 1) * 0.05 * Math.ceil(i / 2);
    for (const t of tests) {
      if (t.name === "Sprint 10m" && i === athleteIds.length - 1 && i > 0) continue;
      const rs = fx.results.filter(r => r.test_id === t.id).sort((a, b) => a.date.localeCompare(b.date));
      if (!rs.length) continue;
      const lower = t.unit === "s" || t.unit === "min";
      const f = lower ? 1 / k : k, r2 = (v: number) => Math.round(v * f * 100) / 100;
      values[aid][t.key] = { first: r2(rs[0].value), last: r2(rs[rs.length - 1].value), lastDate: rs[rs.length - 1].date, n: rs.length };
    }
  });
  const objectives: Record<string, { id: string; start: string; deadline: string }[]> = {};
  athleteIds.forEach((aid, i) => {
    objectives[aid] = i === 0 ? [{ id: "metric:backSquat", start: dstr(now, -28), deadline: dstr(now, 28) }, { id: "metric:cmjHeight", start: dstr(now, -28), deadline: dstr(now, 42) }]
      : i === 1 ? [{ id: "metric:backSquat", start: dstr(now, -14), deadline: dstr(now, 35) }] : [];
  });
  return { tests: tests.map(({ key, name, unit }) => ({ key, name, unit })), values, objectives };
}

/* Parcours de démo (P4, 29/11/2026) : celui d'un sportif à quelques semaines, calculé avec computePath sur
   les séances et tests factices de buildSandboxObjectives (point forme chaque jour de séance). */
export function buildSandboxPath(items: ObjectiveItem[], data: ObjectiveData, now: Date = new Date()): PathState {
  const today = dstr(now, 0);
  return computePath({
    since: dstr(now, -60), today,
    checkins: data.sessions.map(x => x.date), wellness: [],
    sessions: data.sessions.map(x => ({ ...x, target_difficulty: 6 })) as never,
    objectiveMetrics: items.filter(x => x.id.startsWith("metric:")).map(x => x.id.slice(7) as never),
    tests: data.results.map(r => ({ testId: r.test_id, date: r.date, value: r.value, metric: null, lowerIsBetter: false })),
    paid: true, bilanOpenedAt: null,
  });
}
