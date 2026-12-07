import { addDays, format, startOfWeek } from "date-fns";
import { fr } from "date-fns/locale";
import { sessionsLoad } from "@/lib/weekLoad";
import { findProgramForWeek, pickRelevantAssignment, programWeekIndex } from "@/lib/programAssignment";
import { programSportEmoji } from "@/lib/sportCategories";
import { sportShortLabel } from "@/lib/sportShortLabel";
import type { ActivityPreview, ActivitySubject } from "@/lib/activityStatus";

export type ActivityProgramRow = { id: string; name: string; sport: string | null; weeks_count: number; template?: unknown };
export type ActivityAssignmentRow = { start_date: string; acclimatation?: boolean | null; athlete_id?: string | null; user_id?: string | null; programs: ActivityProgramRow | ActivityProgramRow[] | null };
export type ActivitySessionRow = {
  date: string; name: string; done: boolean; target_difficulty?: number | null;
  exercise_media?: Record<string, { result?: { value?: string | number | null; testName?: string } } | null> | null;
};

const isoAdd = (iso: string, n: number) => format(addDays(new Date(iso + "T12:00:00"), n), "yyyy-MM-dd");

/* Test prévu dans une séance (ligne marquée test sans résultat noté), comme objectivePlan.testPlanFor. */
function testOf(s: ActivitySessionRow): string | null {
  for (const m of Object.values(s.exercise_media ?? {})) {
    const r = m?.result;
    if (!r || String(r.value ?? "").trim()) continue;
    return (r.testName ?? "").trim() || "Test";
  }
  return s.name.startsWith("Séance test") ? "Test" : null;
}

/* Aperçu de la feuille Programme (07/12/2026, POC Vg35) : un programme n'est qu'un modèle de séances, l'aperçu
   se calcule donc sur les séances posées, programme ou pas. 3 semaines passées au plus, puis jusqu'à la fin
   (programme) ou 2 semaines vides après la dernière séance prévue (ce qui montre où le plan s'arrête). */
function buildPreview(sessions: ActivitySessionRow[], today: string, monday: string, programEnd: string | null): ActivityPreview | null {
  const recent = sessions.filter(s => s.date >= isoAdd(monday, -21));
  if (!recent.length && !programEnd) return null;
  const mondayOf = (d: string) => format(startOfWeek(new Date(d + "T12:00:00"), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const future = recent.filter(s => s.date >= today && !s.done);
  const lastPlanned = future.reduce<string | null>((m, s) => (!m || s.date > m ? s.date : m), null);
  const firstWeek = recent.length ? recent.reduce((m, s) => (s.date < m ? s.date : m), recent[0].date) : monday;
  let start = mondayOf(firstWeek < monday ? firstWeek : monday);
  const lastWeek = mondayOf([lastPlanned ?? monday, programEnd ?? monday, monday].sort().pop()!);
  const endWeek = programEnd && mondayOf(programEnd) >= lastWeek ? lastWeek : isoAdd(lastWeek, 14);
  const keys: string[] = [];
  for (let w = start; w <= endWeek; w = isoAdd(w, 7)) keys.push(w);
  while (keys.length > 12 && keys[0] < monday) keys.shift();
  start = keys[0];
  const weeks = keys.slice(0, 12).map(k => {
    const end = isoAdd(k, 6);
    const ws = recent.filter(s => s.date >= k && s.date <= end);

    const test = ws.filter(s => s.date >= today && !s.done).map(s => ({ s, t: testOf(s) })).find(x => x.t);
    return {
      monday: k, count: ws.length,
      load: ws.length ? sessionsLoad(ws) : null,
      when: (k < monday ? "past" : k === monday ? "cur" : "future") as "past" | "cur" | "future",
      trophy: test ? `${test.t!.length > 12 ? test.t!.slice(0, 11) + "…" : test.t} ${format(new Date(test.s.date + "T12:00:00"), "d MMM", { locale: fr }).replace(".", "").toUpperCase()}` : null,
    };
  });
  /* Médiane des semaines qui ont des séances (07/12, Gildas : 5, 5, 6 puis 1 donnaient « 4 ») : une semaine
     entamée ou la fin d'une série ne tirent pas le rythme vers le bas. */
  const counts = weeks.filter(w => w.count > 0).map(w => w.count).sort((x, y) => x - y);
  const mid = counts.length >> 1;
  const avg = !counts.length ? 0 : counts.length % 2 ? counts[mid] : Math.round((counts[mid - 1] + counts[mid]) / 2);
  return {
    weeks, perWeek: avg,
    end: programEnd ?? lastPlanned, endIsProgram: !!programEnd,
    upcoming: sessions.filter(s => s.date >= today && !s.done).length,
  };
}

/* Bandeau d'activité (2026-10-04, POC poc-element-activation-v5.html) : fonction pure, partagée par
   GET /api/activity/status et la sandbox, pour que les deux affichent exactement la même chose.
   - `active` (état actuel) : au moins une séance prévue à venir, programme ou pas.
   - `period*` (période affichée : le jour sur l'Accueil, la semaine sur le Planning) : le contenu
     (programme, semaine, jours, thème) suit la période ; le voyant reste la règle de base, une séance
     prévue dans le futur, pas encore faite (à partir de la période affichée si elle est à venir).
   Illustration : l'emoji du sport (programme, puis profil). */
export function buildActivitySubject(
  id: string, name: string, profileSport: string | null,
  assignments: ActivityAssignmentRow[], sessions: ActivitySessionRow[], today: string,
  period?: { from: string; to: string; anchor?: string }, freeLabels?: Record<string, string> | null,
  withPreview = false,
): ActivitySubject {
  const monday = format(startOfWeek(new Date(today + "T12:00:00"), { weekStartsOn: 1 }), "yyyy-MM-dd");
  const sunday = format(addDays(new Date(monday + "T12:00:00"), 6), "yyyy-MM-dd");
  const week = sessions.filter(s => s.date >= monday && s.date <= sunday);
  const next = sessions.filter(s => s.date >= today && !s.done).sort((a, b) => a.date.localeCompare(b.date))[0] ?? null;
  const a = pickRelevantAssignment(assignments);
  const p = a ? (Array.isArray(a.programs) ? a.programs[0] : a.programs) : null;
  const sport = p?.sport ?? profileSport;

  const from = period?.from ?? today;
  const pMonday = format(startOfWeek(new Date(from + "T12:00:00"), { weekStartsOn: 1 }), "yyyy-MM-dd");
  // Voyant : une séance prévue dans le futur (pas encore faite), à partir de la période affichée.
  const anchor = period?.anchor ?? (from > today ? from : today);
  const periodActive = sessions.some(s => s.date >= anchor && !s.done);
  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const d = format(addDays(new Date(pMonday + "T12:00:00"), i), "yyyy-MM-dd");
    const day = sessions.filter(s => s.date === d);
    if (!day.length) return 0 as const;
    return day.every(s => s.done) ? 2 as const : 1 as const;
  });
  const viewed = findProgramForWeek(assignments.map(x => ({ start_date: x.start_date, acclimatation: x.acclimatation, programs: x.programs })), pMonday);
  const viewSport = viewed?.program.sport ?? sport;
  const progEnd = a && p && p.weeks_count ? isoAdd(a.start_date, p.weeks_count * 7 - 1) : null;
  const programEnd = progEnd && progEnd >= today ? progEnd : null;

  return {
    id, name,
    active: !!next,
    label: sportShortLabel(sport),
    emoji: programSportEmoji(sport),
    program: a && p ? { id: p.id, name: p.name, week: Math.min(Math.max(programWeekIndex(a.start_date, today), 0) + 1, p.weeks_count), weeks: p.weeks_count } : null,
    weekDone: week.filter(s => s.done).length,
    weekTotal: week.length,
    next: next ? { date: next.date, name: next.name } : null,
    periodActive,
    periodEmoji: programSportEmoji(viewSport),
    periodProgram: viewed
      ? { id: viewed.program.id, name: viewed.program.name, week: viewed.week, weeks: viewed.program.weeks_count }
      : null,
    weekMonday: pMonday,
    weekDays,
    freeLabel: freeLabels?.[pMonday]?.trim() || null,
    preview: withPreview ? buildPreview(sessions, today, monday, programEnd) : undefined,
  };
}
