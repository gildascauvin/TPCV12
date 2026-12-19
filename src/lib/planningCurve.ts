/* La courbe du Planning (01/12/2026, POC canvas Qo4akUfgghDsDgurwmy5zk « la lecture de l'anneau ») :
   l'anneau de décision déroulé jour par jour. Même échelle (1 = « Repos »), même zone, même couleur.
   - Séance passée : le réel (RPE noté) face à la zone que l'anneau affichait ce jour-là (sessionZone :
     décision enregistrée, sinon proposition, sinon zone par défaut du prévu).
   - Aujourd'hui : l'état de l'anneau de /today (todayRingState, calculé par la page).
   - À venir : la zone suit le prévu (zoneRange(prévu, "low")), comme l'anneau sans point forme.
   - Repos : départ de l'échelle, zone de RestDecisionRing (1, ou 1-3 si bonne récup ; 1-2 si inconnue).
   Deux séances le même jour : la plus dure, comme l'anneau du jour (DayRing). Pur : aucune lecture en base. */

import { recupFromX } from "@/lib/recupRing";
import { zoneRange } from "@/lib/autoregulation";
import { sessionZone, type ResultSession } from "@/lib/sessionInsight";
import { validDecision } from "@/lib/autoregDecisionRecord";
import { rpeRangeAt } from "@/lib/typicalRecovery";
import { proposalPersonal } from "@/lib/autoregPersonal";
import type { SessionRingState } from "@/components/calendar/SessionRing";
import { BEHAVIOR_META } from "@/lib/behaviors";
import type { WellnessDaily } from "@/types";

export type CurveWhen = "past" | "today" | "future";
export interface CurveDay {
  date: string;
  /* Jauge récup × séance (16/12/2026, POC « récup × charge ») : jusqu'où la récup du jour permettait d'aller, sur l'échelle
     de RPE (null = inconnue). Absent = ancien rendu (barre = séance, cadre = zone conseillée). */
  recup?: number | null;
  /* Jour type du sportif ce jour-là (typicalRecovery) : centre de la zone de la séance sur la jauge. */
  typical?: number | null;
  when: CurveWhen;
  rest: boolean;
  /* Valeur posée sur la courbe ce jour-là (réel si connu, sinon prévu ; 1 = repos). */
  value: number;
  /* Le point est un réel (trait plein) ou un prévu (pointillés). */
  real: boolean;
  /* Difficulté prévue (après décision) : rond pointillé quand le réel s'en écarte. */
  plan: number;
  zone: { low: number; high: number };
  /* Prévu d'origine quand une décision l'a sorti de la zone (« −1 » / « +1 » sur la courbe). */
  ghost: number | null;
  /* Séance passée jamais faite : le point du prévu reste creux, la ligne passe au repos. */
  missed: boolean;
  /* La zone du jour s'écarte du prévu (point forme) : sens de l'écart, pour la bulle de contexte. */
  shift: "down" | "up" | null;
  /* Bulle de contexte (curveNotes) : ce qui explique un jour qui sort de l'ordinaire. */
  note?: { icon: "moon" | "behavior" | "down" | "up" | "above" | "below"; text: string } | null;
  /* Repos qui dure : zone remontée par le levier d'engagement (withRestNudge). */
  nudged?: boolean;
  /* Programme (sans dates) : flèche conseillée du prévu vers la zone (simulation de /p/), nom du jour. */
  advise?: boolean;
  label?: string;
  /* Frise d'événements du Programme (04/12/2026, POC « Se projeter ») : ce que ta vie a fait ce jour-là
     (comportements déclarés qui pèsent, nuit courte mesurée), posé sur la ligne au-dessus des barres. */
  events?: { icon: string; label: string }[];
}

type CurveSession = { date: string; done?: boolean | null; rpe?: number | null; target_difficulty?: number | null };

const DEFAULT_REST_HIGH = 2; // RestDecisionRing : zone affichée 1-2 tant que la forme du jour est inconnue
/* Même seuil que RestDayRing (SessionRing.tsx) : bonne récup = il peut bouger un peu (zone 1-3). */
export const restZoneHigh = (recup: number | null | undefined) => recup == null ? DEFAULT_REST_HIGH : recup >= 58 ? 3 : 1;

export function curveDay(date: string, sessions: CurveSession[], todayStr: string, o: {
  /* Anneau du jour calculé par la page comme sur /today. */
  todayRing?: SessionRingState | null;
  /* Récupération relative du jour (même valeur que DayRing restRecup), pour un jour de repos. */
  restRecup?: number | null;
  /* 19/12/2026 (Gildas : « tout aligner, le même calcul ») : la récup de chaque jour de l'écran ; la zone d'un jour vécu
     = les difficultés que cette récup permettait (rpeRangeAt), comme l'anneau. Absent : l'ancienne zone de 2 points. */
  recupOf?: (date: string) => number | null | undefined;
} = {}): CurveDay {
  const when: CurveWhen = date < todayStr ? "past" : date === todayStr ? "today" : "future";
  const top = [...sessions].sort((a, b) => (b.target_difficulty ?? 0) - (a.target_difficulty ?? 0))[0];
  const target = top?.target_difficulty ?? null;
  if (!top || !target) {
    const high = when === "future" ? DEFAULT_REST_HIGH : restZoneHigh(o.restRecup);
    return { date, when, rest: true, value: 1, real: when !== "future", plan: 1, zone: { low: 1, high }, ghost: null, missed: false, shift: null };
  }
  const dec = validDecision(top as never);
  const range = when !== "future" && o.recupOf ? rpeRangeAt(o.recupOf, date, proposalPersonal(top as never)) : null;
  const shiftOf = (zone: { low: number; high: number }) => {
    const orig = Math.round(dec?.original_difficulty ?? target);
    if (range) return range.high < orig ? "down" as const : range.low > orig ? "up" as const : null;
    const base = zoneRange(orig, "low");
    return zone.high < base.zoneHigh ? "down" as const : zone.low > base.zoneLow ? "up" as const : null;
  };
  const ghostOf = (zone: { low: number; high: number }) => {
    const orig = dec?.original_difficulty ?? null;
    return orig != null && Math.round(orig) !== Math.round(target) && (orig < zone.low || orig > zone.high) ? orig : null;
  };
  if (when === "today" && o.todayRing) {
    const z = range ?? o.todayRing.zone ?? (({ zoneLow, zoneHigh }) => ({ low: zoneLow, high: zoneHigh }))(zoneRange(Math.round(target), "low"));
    return { date, when, rest: false, value: o.todayRing.value, real: !!top.done, plan: target, zone: z, ghost: ghostOf(z), missed: false, shift: shiftOf(z) };
  }
  if (when === "future") {
    const z = zoneRange(Math.round(target), "low");
    return { date, when, rest: false, value: target, real: false, plan: target, zone: { low: z.zoneLow, high: z.zoneHigh }, ghost: null, missed: false, shift: null };
  }
  const sz = range ?? sessionZone(top as unknown as ResultSession);
  const zone = sz ? { low: sz.low, high: sz.high } : (({ zoneLow, zoneHigh }) => ({ low: zoneLow, high: zoneHigh }))(zoneRange(Math.round(target), "low"));
  if (top.done) {
    return { date, when, rest: false, value: top.rpe ?? target, real: top.rpe != null, plan: target, zone, ghost: ghostOf(zone), missed: false, shift: shiftOf(zone) };
  }
  // Aujourd'hui sans état d'anneau (abonnement inactif…) : le prévu ; passé non fait : séance manquée.
  return { date, when, rest: false, value: target, real: false, plan: target, zone, ghost: null, missed: when === "past", shift: shiftOf(zone) };
}

/* Valeur que suit la ligne : une séance manquée est un jour sans effort (repos). */
export const lineValue = (d: CurveDay) => (d.missed ? 1 : d.value);
/* La ligne est pleine jusqu'au dernier jour vécu (passé, ou aujourd'hui une fois la séance faite). */
export const isLived = (d: CurveDay) => d.when === "past" || (d.when === "today" && d.real);
export const inZone = (d: CurveDay) => Math.round(d.value) >= d.zone.low && Math.round(d.value) <= d.zone.high;

/* Les événements d'une soirée (et de sa nuit), tels que le point forme du lendemain les déclare : la même liste dans
   la fenêtre de la timeline du Planning et dans la bulle de la courbe des objectifs (13/12, Gildas). */
export function eveningEvents(w0: Pick<WellnessDaily, "device_sleep_minutes" | "behaviors"> | null | undefined): { icon: string; label: string }[] {
  if (!w0) return [];
  return [
    ...(w0.device_sleep_minutes != null && w0.device_sleep_minutes < 420 ? [{ icon: "🌙", label: `Nuit courte · ${fmtSleep(w0.device_sleep_minutes)}` }] : []),
    /* Ce qui aide aussi (15/12, Gildas : « je ne vois pas certains comportements ») : étirements, sieste, marche… */
    ...(w0.behaviors ?? []).map(b => BEHAVIOR_META[b]).filter(m => m).map(m => ({ icon: m.emoji, label: m.label })),
  ];
}
function fmtSleep(min: number) { return `${Math.floor(min / 60)}h${String(Math.round(min % 60)).padStart(2, "0")} de sommeil`; }

/* Bulles de contexte (01/12/2026, règle unique validée par Gildas) : une bulle seulement quand un jour
   s'écarte de ce que l'anneau attendait (zone déplacée par le point forme, réel hors zone, séance non
   faite). Elle dit ce qui s'est passé puis UNE raison : nuit courte mesurée par la montre, sinon premier
   comportement noté, sinon le sens de la récup si la zone a bougé. Rien dans la zone (±1 compris), jamais
   un comportement seul : la répétition relève des bilans. */
export type CurveNote = NonNullable<CurveDay["note"]>;
export function curveNotes(days: CurveDay[], wellnessOf: (date: string) => WellnessDaily | null, voice: "athlete" | "coach" = "athlete",
  /* Raison imposée d'un jour (aujourd'hui : la charge quand elle seule a baissé la zone, decisionCard.chronicReason). */
  reasonOf?: (date: string) => string | null): CurveDay[] {
  const ta = voice === "coach" ? "sa" : "ta";
  return days.map(d => {
    /* Le point forme du lendemain déclare la soirée et la nuit de la veille : ses événements se posent ici. */
    const eve = addDaysIso(d.date, 1);
    /* Aujourd'hui (15/12) : la soirée en cours, dès qu'un comportement est noté avec la pilule (ligne de demain sans point forme). */
    const w0 = d.when === "future" ? null : wellnessOf(eve);
    const events = eveningEvents(w0);
    d = { ...d, events };
    if (d.when === "future" || d.rest) return { ...d, note: null };
    const r = Math.round(d.value);
    const out = d.real && (r > d.zone.high || r < d.zone.low);
    let what: string | null = null, icon: CurveNote["icon"] = "behavior";
    if (out) { what = r > d.zone.high ? `Plus dure que ${ta} zone` : `Plus légère que ${ta} zone`; icon = r > d.zone.high ? "above" : "below"; }
    else if (d.missed) { what = "Séance non faite"; icon = "below"; }
    else if (d.ghost != null) {
      const pts = Math.abs(Math.round(d.plan - d.ghost));
      what = d.plan < d.ghost ? `Allégée −${pts}` : `Surchargée +${pts}`; icon = d.plan < d.ghost ? "down" : "up";
    } else if (d.shift) { what = d.shift === "down" ? "Alléger conseillé" : "Surcharger conseillé"; icon = d.shift; }
    if (!what) return { ...d, note: null };
    const w = wellnessOf(d.date);
    const sleep = w?.device_sleep_minutes != null && w.device_sleep_minutes < 420 ? fmtSleep(w.device_sleep_minutes) : null;
    const behavior = (w?.behaviors ?? []).map(b => BEHAVIOR_META[b]).find(m => m && !m.positive)?.label ?? null;
    const moved = d.shift ?? (d.ghost != null ? (d.plan < d.ghost ? "down" : "up") : null);
    const forced = !out && !d.missed ? reasonOf?.(d.date) ?? null : null;
    const reason = forced ?? sleep ?? behavior ?? (out || d.missed ? null : moved === "down" ? "Récup basse" : moved === "up" ? "Bonne récup" : null);
    return { ...d, note: { icon, text: reason ? `${what} · ${reason}` : what } };
  });
}

/* Repos qui dure (01/12/2026, Gildas) : un levier d'engagement, formulé en occasion, jamais en reproche.
   Un jour sans séance, aujourd'hui ou à venir, voit sa zone monter au-dessus du repos quand la série de
   jours sans séance dépasse l'écart habituel du sportif (sur ses 4 dernières semaines ; 3e jour par
   défaut sans historique). Pas sur une semaine de programme (ses repos sont prévus), et pas aujourd'hui
   si la récup du jour est basse. Même règle pour la courbe du Programme et l'anneau de repos de l'Accueil. */
export const REST_NUDGE_ZONE = { low: 3, high: 5 };
const addDaysIso = (iso: string, n: number) => { const d = new Date(iso + "T12:00:00"); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };

/* Plus longue série de repos « habituelle » (75e centile des écarts entre jours d'entraînement faits sur
   28 jours) ; null tant qu'il y a moins de 3 écarts. */
export function usualRestRun(doneDates: Iterable<string>, todayStr: string): number | null {
  const from = addDaysIso(todayStr, -28);
  const days = Array.from(new Set(Array.from(doneDates).filter(d => d >= from && d < todayStr))).sort();
  const runs: number[] = [];
  for (let i = 1; i < days.length; i++) runs.push(Math.round((Date.parse(days[i]) - Date.parse(days[i - 1])) / 86400000) - 1);
  if (runs.length < 3) return null;
  runs.sort((a, b) => a - b);
  return runs[Math.floor(0.75 * (runs.length - 1))];
}

/* Nombre de jours sans séance d'affilée jusqu'à `date` incluse (séances faites ou prévues). */
export function restStreak(date: string, sessionDates: Set<string>): number {
  let n = 0, d = date;
  while (!sessionDates.has(d) && n < 60) { n++; d = addDaysIso(d, -1); }
  return n;
}

export function restNudgeOn(date: string, todayStr: string, sessionDates: Set<string>, usual: number | null, o: { program: boolean; recup?: number | null }): boolean {
  if (date < todayStr || o.program || sessionDates.has(date)) return false;
  if (date === todayStr && o.recup != null && o.recup < 42) return false;
  return restStreak(date, sessionDates) >= Math.max(3, (usual ?? 2) + 1);
}

export const restNudgeText = (date: string, todayStr: string, voice: "athlete" | "coach" = "athlete") => voice === "coach" ? "Frais : bon jour pour s'entraîner" : date === todayStr ? "Tu es frais : bon jour pour t'entraîner" : "Tu seras frais : bon jour pour t'entraîner";

/* Applique le levier aux jours de repos d'une semaine de la courbe. La bulle n'est posée que sur le premier
   jour allumé d'une série (les suivants gardent la zone haute, sans répéter le texte). */
export function withRestNudge(days: CurveDay[], todayStr: string, sessionDates: Set<string>, usual: number | null, o: { program: boolean; recupOf: (date: string) => number | null; voice?: "athlete" | "coach" }): CurveDay[] {
  let prevLit = false;
  return days.map(d => {
    const lit = d.rest && restNudgeOn(d.date, todayStr, sessionDates, usual, { program: o.program, recup: o.recupOf(d.date) });
    const first = lit && !prevLit;
    prevLit = lit;
    return lit ? { ...d, zone: { ...REST_NUDGE_ZONE }, note: first ? { icon: "up" as const, text: restNudgeText(d.date, todayStr, o.voice) } : null, nudged: true } : d;
  });
}

/* Courbe d'un programme (01/12/2026, /p/, éditeur de programme) : tout est prévu, pas de dates. Une entrée
   par jour (lundi → dimanche) : difficulté de la séance la plus dure (null = repos) et, si une
   recommandation s'applique (simulation de récup), sa zone. Sinon zone par défaut du prévu, comme l'anneau. */
const DAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export function planCurveDays(days: { plan: number | null; zone?: { low: number; high: number } | null }[]): CurveDay[] {
  return days.slice(0, 7).map((d, i) => {
    const date = `2001-01-${String(1 + i).padStart(2, "0")}`; // 01/01/2001 est un lundi
    const label = DAY_NAMES[i];
    if (d.plan == null || d.plan <= 0) return { date, label, when: "future", rest: true, value: 1, real: false, plan: 1, zone: { low: 1, high: 2 }, ghost: null, missed: false, shift: null };
    const base = zoneRange(Math.round(d.plan), "low");
    const zone = d.zone ?? { low: base.zoneLow, high: base.zoneHigh };
    const shift = zone.high < base.zoneHigh ? "down" as const : zone.low > base.zoneLow ? "up" as const : null;
    return { date, label, when: "future", rest: false, value: d.plan, real: false, plan: d.plan, zone, ghost: null, missed: false, shift, advise: shift != null };
  });
}

/* Une semaine de courbe à partir des séances et du point forme d'un sportif (01/12/2026) : le même
   enchaînement que le Programme (curveDay → curveNotes → withRestNudge), pour les calendriers du mois de
   l'Accueil et de Coach Control. `sessions` = toutes les séances connues du sportif (passées et à venir). */
export function buildWeekCurve(o: {
  monday: string; sessions: CurveSession[]; todayStr: string;
  todayRing?: SessionRingState | null;
  wellnessOf: (date: string) => WellnessDaily | null;
  recupOf: (date: string) => number | null;
  program: boolean; voice?: "athlete" | "coach"; reasonToday?: string | null;
}): CurveDay[] {
  const sessionDates = new Set(o.sessions.map(s => s.date));
  const usual = usualRestRun(o.sessions.filter(s => s.done).map(s => s.date), o.todayStr);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = addDaysIso(o.monday, i);
    return curveDay(d, o.sessions.filter(s => s.date === d), o.todayStr, { todayRing: d === o.todayStr ? o.todayRing ?? null : null, restRecup: o.recupOf(d), recupOf: o.recupOf });
  });
  return withRestNudge(curveNotes(days, o.wellnessOf, o.voice ?? "athlete", d => d === o.todayStr ? o.reasonToday ?? null : null),
    o.todayStr, sessionDates, usual, { program: o.program, recupOf: o.recupOf, voice: o.voice });
}

/* Retour quand on touche un point (01/12/2026) : la carte du jour s'éclaire brièvement (et une vibration légère
   dans l'app native, posée par l'appelant), pour qu'on voie quelle carte la courbe vient de montrer. */
export function flashDayCard(el: Element | null | undefined) {
  const card = (el?.querySelector(".week-col-width") ?? el) as HTMLElement | null;
  if (!card?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  card.animate(
    [{ boxShadow: "0 0 0 3px rgba(240,97,42,.95)" }, { boxShadow: "0 0 0 3px rgba(240,97,42,.95)", offset: .35 }, { boxShadow: "0 0 0 3px rgba(240,97,42,0)" }],
    { duration: 1100, easing: "ease-out", delay: 250 },
  );
}


/* Récup du jour sur la jauge du Programme : même règle que l'anneau (18/12/2026) : la récupération du jour, séance ou
   repos ; la zone de la séance se pose dessus. */
export function withRecupGauge(days: CurveDay[], recupX: (date: string) => number | null | undefined, typicalAt?: (date: string) => number | null): CurveDay[] {
  return days.map(d => {
    const x = d.when === "future" ? null : recupX(d.date);
    if (x == null) return { ...d, recup: null };
    return { ...d, recup: recupFromX(x), typical: typicalAt?.(d.date) ?? null };
  });
}
