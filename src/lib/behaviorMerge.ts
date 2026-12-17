/* Une seule liste de comportements (15/12) : ceux du point forme, plus ceux notés avec la pilule qui attendent le
   prochain point forme. Une fois le point forme fait, sa liste fait foi (la pilule l'a pré-cochée, le sportif a pu
   corriger). Utilisé par la timeline (Accueil, Programme) et la courbe de trajectoire. */
import type { BehaviorLog } from "@/lib/forecast";
import type { WellnessDaily } from "@/types";

type Row = Pick<WellnessDaily, "date" | "behaviors"> & { bedtime?: string | null };

export function mergeLoggedBehaviors<T extends Row>(rows: T[], logs: BehaviorLog[]): T[] {
  if (!logs.length) return rows;
  const byDate = new Map<string, string[]>();
  for (const l of logs) {
    if (!l.for_date) continue;
    const ks = byDate.get(l.for_date) ?? [];
    if (!ks.includes(l.key)) ks.push(l.key);
    byDate.set(l.for_date, ks);
  }
  if (!byDate.size) return rows;
  const out = rows.map(r => {
    const ks = byDate.get(r.date);
    if (!ks) return r;
    byDate.delete(r.date);
    if (r.bedtime != null) return r;
    return { ...r, behaviors: Array.from(new Set([...(r.behaviors ?? []), ...ks])) };
  });
  /* Pas encore de ligne ce jour-là : une ligne sans scores, seulement les comportements. */
  byDate.forEach((ks, date) => out.push({ date, behaviors: ks, bedtime: null } as unknown as T));
  return out.sort((a, b) => a.date.localeCompare(b.date));
}
