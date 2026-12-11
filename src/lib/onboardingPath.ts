/* Parcours de l'onboarding (extrait d'OnboardingFlow.tsx le 2026-10-17, pour être testé seul :
   scripts/onboarding-path.test.ts). Fonction pure : aucun accès au navigateur ni à la base.

   Parcours "Elite" (POC https://claude.ai/artifact/HopwXw7gFnAdRLpB496JvE, v26), derrière un
   interrupteur (readEliteFlag) : désactivé, le parcours est exactement celui d'avant.
   Argumentaire avant paywall (2026-10-29, POC https://claude.ai/artifact/Ma3E6NB8dAAhd7HwjjuVF7) :
     Sportif direct  : value_intro → decision_2a → account → questions programme → ob_plan (son
                       programme tel quel, ouvre le check-in) → ob_health (app iOS) → ob_insight
                       (le bilan de son point forme) → ob_decide (« Tu fais quoi ? ») → ob_week (la
                       jauge de décision) → ob_pay ; rappels en feuille sur le bilan (08/11)
     Programme claimé : mêmes écrans sans les questions de programme.
     Sans programme (« plus tard », génération ou import raté) : mêmes écrans, une séance type de son
                       sport à la place du programme.
     Invité par un coach : value_intro → account, puis l'app directement (la checklist prend le relais ;
                       coach gratuit : le paywall arrive par le gating de l'app).
     Coach : value_intro → decision_2b → account → ob_sport → ob_count → questions programme →
                       ob_plan (son programme tel quel, puis le prénom d'un de ses sportifs et son point
                       forme imaginé) → ob_insight → ob_decide → ob_week (la séance de ce sportif) →
                       ob_invite → ob_pay (claimé : ob_count seul) ; rappels en feuille sur le bilan (08/11). */

export type Role = "athlete" | "coach";
export type ObHas = "import" | "generate" | "later" | null;

export type StepId =
  | "value_intro"
  | "decision_2a" | "decision_2b"
  | "account"
  // Questions post-signup (2026-10-05) : la configuration du « device » (le programme).
  | "ob_sport" | "ob_program" | "ob_import" | "ob_goal" | "ob_weak" | "ob_days" | "ob_invite"
  // Onboarding vécu coach (18/11) : « Comment tu sais qu'un sportif est fatigué ? » (miroir de l'impuissance).
  | "ob_know"
  // Parcours Elite (2026-10-17).
  | "ob_when" | "ob_mirror" | "ob_health" | "ob_checkin" | "ob_week" | "ob_notif" | "ob_pay"
  // Parcours Elite coach (2026-10-19) : taille du groupe, puis Coach Control démo.
  | "ob_count" | "ob_control"
  // Argumentaire avant paywall (2026-10-29).
  | "ob_plan" | "ob_decide" | "ob_insight"
  // Onboarding vécu (2026-11-15, POC 61zkoU967UzqLb2dSTYGko v40) : questions de forme, problème, déclic, offre.
  | "ob_freq" | "ob_stag" | "ob_habits" | "ob_fact" | "ob_sess" | "ob_note" | "ob_avap" | "ob_path" | "ob_trial"
  // Visite des 3 onglets (06/12/2026, POC « Se projeter » Xj5bDDG2NowLZeitdE2LiA) : Objectifs, Programme, mini bilan, heure de demain.
  | "ob_date" | "ob_traj" | "ob_prog" | "ob_mini" | "ob_hour";

export const ATHLETE_PATH: StepId[] = ["value_intro", "decision_2a", "account"];
export const COACH_PATH: StepId[] = ["value_intro", "decision_2b", "account"];
export const PROGRAM_ATHLETE_PATH: StepId[] = ["value_intro", "decision_2a", "account"];
export const PROGRAM_COACH_PATH: StepId[] = ["value_intro", "decision_2b", "account"];
/* Sportif invité par un coach : l'inscription seule, puis l'app (2026-10-29, aussi en parcours Elite). */
export const INVITE_ATHLETE_PATH: StepId[] = ["value_intro", "account"];

/* Écrans propres au parcours Elite, dans l'ordre. On ne revient jamais d'un de ces écrans vers les
   questions de programme : le programme est déjà en cours de création à partir de ob_when. */
export const ELITE_STEPS: StepId[] = ["ob_plan", "ob_health", "ob_insight", "ob_decide", "ob_week", "ob_invite", "ob_notif", "ob_pay"];
/* Questions qui construisent le programme : un écran Elite n'y revient jamais en arrière. */
export const PROGRAM_QUESTION_STEPS: StepId[] = ["ob_sport", "ob_program", "ob_import", "ob_goal", "ob_weak", "ob_days"];

export interface PathOptions {
  role: Role;
  has: ObHas;
  claimed: boolean;
  /** Lien d'invitation d'un coach valide (ne concerne que le rôle sportif). */
  invited: boolean;
  elite?: boolean;
  /** Le coach qui invite paie : l'accès du sportif est gratuit, pas de paywall. */
  coachPaying?: boolean;
  /** Apple Santé lisible (app iOS). */
  healthAvailable?: boolean;
  /** Notifications activables (app iOS avec le plugin, ou web push). */
  pushAvailable?: boolean;
  /** false dès qu'on sait qu'aucun programme n'a été créé (génération ou import en échec). */
  programReady?: boolean;
  /** Onboarding vécu (sportif direct seulement pour l'instant). */
  vecu?: boolean;
  /** Visite des 3 onglets (06/12/2026), par défaut pour les sportifs depuis le 12/12/2026. */
  tour?: boolean;
}

/* Onboarding vécu, sportif : value_intro = présignup, account = carte de membre. Pas de programme créé
   (chantier activation à part). Programme claimé : sport, objectif et rythme sont connus par le programme. */
export function vecuAthletePath(o: Pick<PathOptions, "claimed" | "healthAvailable">): StepId[] {
  /* v55 (20/11, Gildas) : plus de point faible ni de « Ce que tu gagnes » (ob_path, le paywall le porte). ob_habits =
     le VRAI point forme du jour (« Qu'as-tu prévu aujourd'hui ? » puis les questions de l'app), enregistré. */
  const q: StepId[] = o.claimed ? [] : ["ob_sport", "ob_goal", "ob_days"];
  /* Le point forme enchaîne sur le déclic (20/11) ; « Ce que tes réponses disent » vient après, personnalisé par lui. */
  return ["value_intro", "account", ...q, "ob_stag", "ob_habits", ...(o.healthAvailable ? ["ob_health" as StepId] : []),
    "ob_sess", "ob_fact", "ob_hour", "ob_pay"];
}

/* Visite des 3 onglets (06/12/2026, POC « Se projeter », Gildas : « le produit EST l'onboarding, mis en scène »).
   Douleur (questions et heures de la prod), puis l'app dans l'ordre de ses onglets : Objectifs (objectif, date du
   test, trajectoire), Programme (ses barres), Aujourd'hui (Santé si lisible, le vrai point forme complet, le mini
   bilan qui le clôt, l'anneau et la séance ajustée puis les séries), l'heure de demain, le rappel, le paiement.
   Pas de point faible, pas de « Ce que tes réponses disent » (ses chiffres vont au paiement). Programme claimé :
   le parcours vécu habituel. */
export function vecuTourPath(o: Pick<PathOptions, "healthAvailable">): StepId[] {
  /* 08/12 (Gildas) : plus de choix d'objectif ni de date (la trajectoire globale suffit), ni de question de faiblesse
     (options génériques, casse le rythme) ; le point forme se clôt sur l'anneau, sans mini bilan. */
  /* 08/12 soir (Gildas, « ça engage », règles façon Opal) : l'objectif revient, en un tap sur les 3 tests « Pour toi »,
     sans date (fin du programme). Son point faible est posé avant ses heures (09/12, Gildas : toutes les questions avant le résultat de la frustration, la suite n'est que de la config/activation) : il met son test en tête des 5
     suggestions et oriente le programme. */
  /* 09/12 soir (POC hf-chat) : fil de conversation ; ob_weak porte désormais « Tu t'entraînes pour quoi ? ». */
  /* 11/12 (POC « Version actuelle », Gildas : « paywall à la fin ») : programme, point forme, séance ajustée (Elite),
     séries (ob_avap), bilan du lundi (ob_insight), puis ob_hour = carte de membre + heure de demain (fusion de la fête et
     de l'heure), puis comparatif, paiement et « Rendez-vous demain » dans ob_pay. Plus de rappel d'essai (ob_trial). */
  /* 11/12 soir (POC validé) : objectif + trajectoire sur un écran (ob_goal), séries en 2e temps de la séance (ob_sess,
     comme la prod), heure de demain seule, comparatif en 1re phase d'ob_pay, puis le paiement de prod et l'app. */
  return ["value_intro", "account", "ob_sport", "ob_weak", "ob_days", "ob_stag", "ob_goal", "ob_prog",
    ...(o.healthAvailable ? ["ob_health" as StepId] : []), "ob_habits", "ob_sess", "ob_insight", "ob_hour", "ob_pay"];
}

/* Onboarding vécu, coach (18/11, parallèle du sportif) : même présignup (Trame, voix coach), questions du groupe,
   miroir de l'impuissance, déclic au radar, offre au prix par sportif, puis l'invitation du premier sportif. */
export function vecuCoachPath(o: Pick<PathOptions, "claimed">): StepId[] {
  /* Pas d'objectif (18/11, Gildas : chaque sportif a le sien). Sports : plusieurs choix possibles. */
  const q: StepId[] = o.claimed ? ["ob_count"] : ["ob_sport", "ob_count"];
  /* v55 (20/11) : déclic avant « Ce que ça dit de ton groupe », plus d'écran de gains (le paywall le porte). */
  return ["value_intro", "account", ...q, "ob_know", "ob_habits", "ob_sess", "ob_fact", "ob_trial", "ob_pay", "ob_invite"];
}

export function isInvitedAthlete(o: Pick<PathOptions, "role" | "invited">): boolean {
  return o.invited && o.role === "athlete";
}

export function buildOnboardingPath(o: PathOptions): StepId[] {
  const invited = isInvitedAthlete(o);
  const coach = o.role === "coach";
  /* 11/12 soir (Gildas) : /p/ (programme claimé) et /o/ passent par la même visite ; le programme claimé reste dans sa
     bibliothèque, le générateur lui construit une version sur mesure. */
  if (o.vecu && o.tour && !coach && !invited) return vecuTourPath(o);
  if (o.vecu && !coach && !invited) return vecuAthletePath(o);
  if (o.vecu && coach) return vecuCoachPath(o);

  if (!o.elite) {
    if (invited) return INVITE_ATHLETE_PATH;
    const base = o.claimed ? (coach ? PROGRAM_COACH_PATH : PROGRAM_ATHLETE_PATH) : (coach ? COACH_PATH : ATHLETE_PATH);
    const post: StepId[] = [];
    if (!o.claimed) {
      post.push("ob_sport", "ob_program");
      if (o.has === "import") post.push("ob_import");
      else if (o.has !== "later") post.push("ob_goal", "ob_weak", "ob_days");
    }
    if (coach) post.push("ob_invite");
    return [...base, ...post];
  }

  if (coach) {
    const base = o.claimed ? PROGRAM_COACH_PATH : COACH_PATH;
    const post: StepId[] = [];
    if (!o.claimed) post.push("ob_sport");
    post.push("ob_count");
    if (!o.claimed) {
      post.push("ob_program");
      if (o.has === "import") post.push("ob_import");
      else if (o.has !== "later") post.push("ob_goal", "ob_weak", "ob_days");
    }
    /* Rappels : feuille posée sur le bilan (ob_insight), plus d'écran ob_notif (08/11). */
    post.push("ob_plan", "ob_insight", "ob_decide", "ob_week", "ob_invite");
    post.push("ob_pay");
    return [...base, ...post];
  }

  if (invited) return INVITE_ATHLETE_PATH;
  const base = o.claimed ? PROGRAM_ATHLETE_PATH : ATHLETE_PATH;
  const post: StepId[] = [];
  if (!o.claimed) {
    post.push("ob_sport", "ob_program");
    if (o.has === "import") post.push("ob_import");
    else if (o.has !== "later") post.push("ob_goal", "ob_weak", "ob_days");
  }
  // Sans programme exploitable, ob_plan et ob_week prennent une séance type de son sport : toujours là.
  post.push("ob_plan");
  if (o.healthAvailable) post.push("ob_health");
  post.push("ob_insight", "ob_decide", "ob_week");
  post.push("ob_pay");
  return [...base, ...post];
}

/* Interrupteur du parcours Elite : ALLUMÉ pour tout le monde depuis le 2026-10-18. Le couper :
   NEXT_PUBLIC_ELITE_ONBOARDING=0 sur Vercel puis redéployer. `?elite=1` / `?elite=0` dans l'URL force
   un parcours pour un test (mémorisé, pour survivre à la redirection Google ou au lien de l'email). */
const ELITE_KEY = "tpc_elite_onboarding";
export function readEliteFlag(): boolean {
  const envOn = process.env.NEXT_PUBLIC_ELITE_ONBOARDING !== "0";
  if (typeof window === "undefined") return envOn;
  try {
    const p = new URLSearchParams(window.location.search).get("elite");
    if (p === "1" || p === "0") localStorage.setItem(ELITE_KEY, p);
    const s = localStorage.getItem(ELITE_KEY);
    if (s === "1") return true;
    if (s === "0") return false;
  } catch { /* stockage bloqué */ }
  return envOn;
}

/* Interrupteur de l'onboarding vécu : ALLUMÉ pour tous depuis le 20/11 (Gildas : toute la prod, pas d'A/B).
   `?vecu=0` l'éteint sur un appareil (mémorisé), NEXT_PUBLIC_VECU_ONBOARDING=0 l'éteint pour tous. */
const VECU_KEY = "tpc_vecu_onboarding";
export function readVecuFlag(): boolean {
  const envOn = process.env.NEXT_PUBLIC_VECU_ONBOARDING !== "0";
  if (typeof window === "undefined") return envOn;
  try {
    const p = new URLSearchParams(window.location.search).get("vecu");
    if (p === "1" || p === "0") localStorage.setItem(VECU_KEY, p);
    const s = localStorage.getItem(VECU_KEY);
    if (s === "1") return true;
    if (s === "0") return false;
  } catch { /* stockage bloqué */ }
  return envOn;
}

/* Visite des 3 onglets : ALLUMÉE pour tous les sportifs depuis le 12/12/2026 (Gildas : « tu remplaces l'ancien
   parcours »). `?tour=0` l'éteint sur un appareil (mémorisé, support), `?tour=1` la rallume. */
const TOUR_KEY = "tpc_tour_onboarding";
export function readTourFlag(): boolean {
  if (typeof window === "undefined") return false;
  try {
    const p = new URLSearchParams(window.location.search).get("tour");
    if (p === "1" || p === "0") localStorage.setItem(TOUR_KEY, p);
    return localStorage.getItem(TOUR_KEY) !== "0";
  } catch { return false; }
}
