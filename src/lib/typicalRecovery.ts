/* Jour type du sportif (18/12/2026, Gildas, POC « anneau récup × séance » version A) : sa récupération habituelle,
   la médiane de la récupération de l'app (ressenti relatif + Forme, celle de Progression) sur les 42 jours avant le
   jour, à partir de 5 points forme (le seuil de la norme relative, WELLNESS_BASELINE_PROVISIONAL_MIN_DAYS). Null sinon : la norme (50) sert de jour type. La zone de la séance se pose dessus
   (seanceZoneX). */
import { recupAggregatePos } from "@/lib/metricCards";
import { rpeRangeForX } from "@/lib/autoregulation";
import { formAt } from "@/lib/checkinInsight";
import { relativeWellnessByDate } from "@/lib/wellnessBaseline";
import type { WellnessDaily } from "@/types";

export const TYPICAL_WINDOW_DAYS = 42;
export const TYPICAL_MIN_DAYS = 5;

type Sess = { date: string; rpe: number | null; duration: number | null; done: boolean };

export function medianOrNull(values: number[]): number | null {
  if (values.length < TYPICAL_MIN_DAYS) return null;
  const v = [...values].sort((a, b) => a - b), k = v.length >> 1;
  return v.length % 2 ? v[k] : (v[k - 1] + v[k]) / 2;
}

/* Depuis une récup par jour déjà calculée par l'écran (même chiffre que son anneau). */
export function typicalFrom(xOf: (iso: string) => number | null | undefined, iso: string): number | null {
  const out: number[] = [];
  const t = new Date(iso + "T12:00:00");
  for (let i = 1; i <= TYPICAL_WINDOW_DAYS; i++) {
    const d = new Date(t); d.setDate(t.getDate() - i);
    const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    const x = xOf(ds);
    if (x != null && Number.isFinite(x)) out.push(x);
  }
  return medianOrNull(out);
}

const cache = new Map<string, number | null>();
/* Depuis les points forme et les séances : la récupération de chaque jour comme l'anneau de ce jour-là. */
export function typicalRecovery(rows: WellnessDaily[] | null | undefined, sessions: Sess[] | null | undefined, iso: string): number | null {
  if (!rows?.length) return null;
  const last = rows.reduce((m, r) => (r.date > m ? r.date : m), "");
  const key = `${iso}|${rows.length}|${last}|${sessions?.length ?? 0}`;
  if (cache.has(key)) return cache.get(key)!;
  const rel = relativeWellnessByDate(rows, TYPICAL_WINDOW_DAYS + 1, new Date(iso + "T12:00:00"));
  const v = typicalFrom(d => {
    const feel = rel[d];
    if (feel == null) return null;
    const pos = recupAggregatePos({ relativeScore: feel, form: sessions ? formAt(sessions, d) : null });
    return pos == null ? feel : pos * 100;
  }, iso);
  if (cache.size > 500) cache.clear();
  cache.set(key, v);
  return v;
}

/* Récup de chaque jour depuis les points forme et les séances (19/12/2026), comme typicalRecovery : ressenti relatif
   + Forme de ce jour-là. Pour juger les séances faites là où l'écran n'a pas déjà sa récup par jour (Progression). */
export function recupXOf(rows: WellnessDaily[] | null | undefined, sessions: Sess[] | null | undefined): (iso: string) => number | null {
  if (!rows?.length) return () => null;
  const first = rows.reduce((m, r) => (r.date < m ? r.date : m), rows[0].date);
  const last = rows.reduce((m, r) => (r.date > m ? r.date : m), "");
  const days = Math.round((Date.parse(`${last}T12:00:00Z`) - Date.parse(`${first}T12:00:00Z`)) / 86400000) + 1;
  const rel = relativeWellnessByDate(rows, days, new Date(last + "T12:00:00"));
  const memo = new Map<string, number | null>();
  return (iso: string) => {
    if (memo.has(iso)) return memo.get(iso)!;
    const feel = rel[iso];
    let v: number | null = null;
    if (feel != null) { const pos = recupAggregatePos({ relativeScore: feel, form: sessions ? formAt(sessions, iso) : null }); v = pos == null ? feel : pos * 100; }
    memo.set(iso, v);
    return v;
  };
}

/* Difficultés que la récup de ce jour-là permettait (rpeRangeForX), jour type compris. null sans point forme. */
export function rpeRangeAt(xOf: (iso: string) => number | null | undefined, iso: string, personal?: { shift?: number; shiftHigh?: number; penalty?: number } | null): { low: number; high: number } | null {
  const x = xOf(iso);
  if (x == null || !Number.isFinite(x)) return null;
  return rpeRangeForX(x, { ...(personal ?? {}), typical: typicalFrom(xOf, iso) });
}
