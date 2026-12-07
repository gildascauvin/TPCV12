/* Le test d'un objectif est une vraie séance (30/11/2026, Gildas) : un objectif n'a plus de date choisie. Sa date
   vient du Programme : la prochaine séance prévue qui contient ce test (ligne marquée test, comme « 🧪 Test » de
   l'éditeur ou « Planifier le test »). Reconnu par les exercices, pas par le nom de la séance : une journée de
   tests sert plusieurs objectifs, un test ajouté à la main dans une séance normale compte aussi. Pur. */

import { canonicalMetricKey, type MetricKey } from "@/lib/testNorms";
import { lineServesMetric } from "@/lib/programServes";

export interface PlanSession {
  id?: string; name?: string | null;
  date: string; done: boolean; notes?: string | null;
  exercise_media?: Record<string, { result?: { value?: string; unit?: string; testName?: string; target?: string } } | undefined> | null;
}
export interface TestPlan {
  /** Prochain test prévu (aujourd'hui compris), sans résultat noté. */
  next: string | null;
  /** Autres tests prévus après celui-là. */
  more: number;
  /** Test passé ces 14 derniers jours, résultat pas encore noté. */
  pending: string | null;
  /** Cible choisie pour le prochain test (par le sportif ou son coach), sinon null : jamais calculée. */
  target: number | null;
  /** La séance du prochain test (pour l'ouvrir ou annuler le test). */
  nextSession: PlanSession | null;
}

const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T12:00:00`) + n * 86400000).toISOString().slice(0, 10);

/** Cette séance contient-elle le test de cette mesure ? Et son résultat est-il déjà noté ? */
function testLine(metric: MetricKey, s: PlanSession): { has: boolean; noted: boolean; target: number | null } {
  const lines = (s.notes ?? "").split("\n");
  let has = false, noted = false, target: number | null = null;
  for (const [k, m] of Object.entries(s.exercise_media ?? {})) {
    const r = m?.result;
    if (!r) continue;
    const line = lines[Number(k)] ?? "";
    /* Le nom du test, quand la séance le donne, fait foi (07/12/2026 : « Clean & Jerk : test » se lisait aussi
       comme un test de Jerk et de Power jerk, la ligne contenant « jerk »). La ligne ne sert qu'à défaut. */
    const byName = r.testName ? canonicalMetricKey(r.testName.trim().toLowerCase()) === metric : false;
    if (r.testName ? !byName : !(line.trim() && lineServesMetric(metric, line))) continue;
    has = true;
    if ((r.value ?? "").toString().trim()) noted = true;
    const tg = r.target ? Number(String(r.target).replace(",", ".")) : NaN;
    if (Number.isFinite(tg) && tg > 0) target = tg;
  }
  return { has, noted, target };
}

export function testPlanFor(metric: MetricKey, sessions: PlanSession[], today: string): TestPlan {
  const upcoming: { date: string; target: number | null; s: PlanSession }[] = [];
  let pending: string | null = null;
  const from = addDays(today, -14);
  for (const s of sessions) {
    if (!s?.date) continue;
    const t = testLine(metric, s);
    if (!t.has || t.noted) continue;
    if (s.date >= today && !s.done) upcoming.push({ date: s.date, target: t.target, s });
    else if (s.date < today && s.date >= from && (!pending || s.date > pending)) pending = s.date;
  }
  upcoming.sort((a, b) => a.date.localeCompare(b.date));
  return { next: upcoming[0]?.date ?? null, more: Math.max(0, upcoming.length - 1), pending, target: upcoming[0]?.target ?? null, nextSession: upcoming[0]?.s ?? null };
}

/** Annuler un test planifié (30/11) : séance test dédiée → la supprimer ; test ajouté dans une séance normale
 *  (« X : test… ») → retirer la ligne ; ligne existante marquée test → elle redevient un exercice normal. */
export function cancelTestEdit(metric: MetricKey, s: PlanSession): { kind: "delete" } | { kind: "update"; notes: string; exercise_media: NonNullable<PlanSession["exercise_media"]> } {
  if ((s.name ?? "").startsWith("Séance test")) return { kind: "delete" };
  const lines = (s.notes ?? "").split("\n");
  const media = { ...(s.exercise_media ?? {}) };
  for (const [k, m] of Object.entries(media)) {
    const r = m?.result;
    if (!r) continue;
    const line = lines[Number(k)] ?? "";
    const mine = r.testName ? canonicalMetricKey(r.testName.trim().toLowerCase()) === metric : !!(line.trim() && lineServesMetric(metric, line));
    if (!mine) continue;
    const at = Number(k);
    if (/:\s*test\b/i.test(line)) {
      lines.splice(at, 1);
      const shifted: typeof media = {};
      for (const [k2, v] of Object.entries(media)) { const n = Number(k2); if (n === at) continue; shifted[Number.isInteger(n) && n > at ? String(n - 1) : k2] = v; }
      return { kind: "update", notes: lines.join("\n"), exercise_media: shifted };
    }
    const rest = { ...m };
    delete rest.result;
    media[k] = rest;
    return { kind: "update", notes: lines.join("\n"), exercise_media: media };
  }
  return { kind: "update", notes: s.notes ?? "", exercise_media: media };
}

/** Tests datés (02/12/2026) : chaque mesure dont un test est marqué (testName) dans une séance à venir, sans
 *  résultat, à sa date la plus proche. Plus d'« objectif suivi » côté sportif : un test daté = un trophée.
 *  Strict sur testName (le rapprochement par nom de ligne servirait une quinzaine de mouvements voisins). */
export function plannedTestDates(sessions: PlanSession[], today: string): Map<MetricKey, string> {
  const out = new Map<MetricKey, string>();
  for (const s of sessions) {
    if (!s?.date || s.done || s.date < today) continue;
    for (const m of Object.values(s.exercise_media ?? {})) {
      const r = m?.result;
      if (!r?.testName || String(r.value ?? "").trim()) continue;
      const k = canonicalMetricKey(r.testName.trim().toLowerCase());
      if (k && (!out.has(k) || s.date < out.get(k)!)) out.set(k, s.date);
    }
  }
  return out;
}
