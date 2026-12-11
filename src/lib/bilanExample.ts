


import { addDaysIso as addDays } from "@/lib/progressionCurve";
import { computeBilan, periodFor, type Bilan, type BilanCheckin, type BilanSession, type BilanSlide } from "@/lib/bilan";

/* Bilan d'exemple pour l'onboarding (visite des onglets, 06/12/2026, Gildas : « le vrai bilan, pas celui de
   l'onboarding ») : 6 semaines d'un sportif fictif, à son rythme et sur ses jours, passées dans le VRAI moteur
   (computeBilan). Les écrans sont donc ceux de l'app ; seuls les chiffres sont d'exemple. Déterministe.
   12/12 (Gildas : « les leviers qui ressortent de son point forme ») : `behaviors` = ce qu'il a coché à son point
   forme, rejoué deux soirs par semaine ; `program` = les séances de son vrai programme, pour que la récup parle
   de son sport (« une grosse séance de fractionné »). */

const rnd = (seed: number) => { const x = Math.sin(seed * 9301 + 49297) * 233280; return x - Math.floor(x); };

/* Ce qui fatigue (mesuré par le bilan) : soirée = écran Fatigue, le reste = écran Leviers. */
const SOIREE = ["alcohol", "social_out"];
const NEG = ["screen_late", "late_sleep", "caffeine_late", "heavy_meal", "tobacco", "travel"];
const POS = ["walk", "stretching", "reading", "meditation", "hydration", "cold_shower"];
export const tourLevers = (behaviors: string[] | null | undefined) => (behaviors ?? []).filter(b => SOIREE.includes(b) || NEG.includes(b));

export function exampleBilan(today: string, days: number[], opts?: { behaviors?: string[] | null; program?: { notes: string; target: number }[]; all?: boolean }): Bilan {
  const train = days.length ? days : [0, 2, 4];
  const bw = 42 - ((new Date(`${today}T12:00:00`).getDay() + 6) % 7) - 7;
  const start = addDays(today, -42), signupAt = `${addDays(today, -60)}T08:00:00.000Z`;
  const sessions: BilanSession[] = [], checkins: BilanCheckin[] = [];
  /* Rien coché qui fatigue : une soirée, l'exemple que tout le monde reconnaît. Sans opts : l'exemple d'origine. */
  /* 12/12 (Gildas : l'écran « Tes leviers » avec une ligne qui aide et une qui pénalise) : ce qu'il a coché qui pèse
     (sinon l'écran tard), ses soirées s'il en a coché, et ce qui l'aide (coché, sinon la marche). */
  const ticked = opts?.behaviors ?? [];
  const neg = ticked.filter(b => NEG.includes(b)), pos = ticked.filter(b => POS.includes(b));
  const own = !opts ? [] : [...(neg.length ? neg : ["screen_late"]), ...ticked.filter(b => SOIREE.includes(b)), ...(pos.length ? pos : ["walk"])];
  const prog = (opts?.program ?? []).filter(p => p.notes.trim());
  const hardK = prog.length ? prog.reduce((b, p, k) => (p.target > prog[b].target ? k : b), 0) : -1;
  /* Soirs où chaque levier revient : 2 par semaine, jamais le lendemain ni le surlendemain de sa grosse séance
     (une soirée y cacherait sa récup). */
  const hardDow = hardK >= 0 && hardK < train.length ? train[hardK] : -1;
  const free = [5, 1, 6, 3, 2, 4, 0].filter(d => hardDow < 0 || (d !== (hardDow + 1) % 7 && d !== (hardDow + 2) % 7));
  const leverDays = (k: number) => [free[(2 * k) % free.length], free[(2 * k + 1) % free.length]];
  const hardDates = new Set<string>();
  for (let i = 0; i < 42; i++) {
    const date = addDays(start, i), dow = (new Date(`${date}T12:00:00`).getDay() + 6) % 7;
    let behaviors: string[], dip: number, lift = 0;
    if (own.length) {
      behaviors = own.filter((_, k) => leverDays(k).includes(dow));
      const bad = behaviors.filter(b => !POS.includes(b));
      dip = bad.some(b => SOIREE.includes(b)) ? 2.6 : bad.length ? 1.8 : 0;
      lift = behaviors.some(b => POS.includes(b)) ? 1.2 : 0;
    } else {
      /* Ce que déclare le point forme de ce jour (la veille au soir) : coucher tard deux soirs par semaine, une soirée
         le week-end (une sur deux le vendredi), du stretching les soirs de séance. Ces matins-là se ressentent. */
      const late = dow === 1 || dow === 3, out = dow === 6 || (dow === 5 && i % 2 === 0), stretch = [0, 2, 4].includes(dow) && !out;
      dip = out ? 2.6 : late ? 1.6 : 0; lift = stretch ? 0.9 : 0;
      behaviors = [...(late ? ["late_sleep", "screen_late"] : []), ...(out ? ["social_out", "alcohol"] : []), ...(stretch ? ["stretching"] : []), ...(dow === 6 ? ["walk"] : [])];
    }
    /* Lendemain (et surlendemain, moins) d'une grosse séance de son programme : la forme ressentie se creuse. */
    if (hardDates.has(addDays(date, -1))) dip += 1.4;
    else if (hardDates.has(addDays(date, -2))) dip += 0.3;
    const r = rnd(i + 1);
    const sleep = Math.round(Math.max(2, Math.min(10, 6.5 + r * 2.5 - dip + lift)));
    const stress = Math.round(3 + rnd(i + 50) * 3 + (dip >= 2.6 ? 1 : 0));
    const recovery = Math.round(Math.max(2, Math.min(10, 6.5 + rnd(i + 90) * 2.5 - dip + lift)));
    const motivation = Math.round(Math.max(2, Math.min(10, 6 + rnd(i + 130) * 3 - dip / 2)));
    const score = Math.round(((sleep + (10 - stress) + recovery + motivation) / 4) * 10);
    checkins.push({ date, sleep, stress, recovery, motivation, score, behaviors, bedtime: behaviors.includes("late_sleep") ? "00:30" : "22:45", device_sleep_minutes: null, device_hrv_ms: null, created_at: `${date}T07:30:00.000Z` });
    if (train.includes(dow) && date < today) {
      const k = train.indexOf(dow);
      const p = prog.length ? prog[k % prog.length] : null;
      const hard = p ? k % prog.length === hardK : false;
      const target = p ? Math.max(3, Math.min(9, Math.round(p.target))) : k % 2 === 0 ? 7 : 5;
      const adj = score < 55 ? -2 : 0, rpe = hard ? 9 : Math.max(2, Math.min(10, target + adj + (rnd(i + 170) > .8 ? 1 : 0)));
      if (hard) hardDates.add(date);
      /* Avec son programme (12/12, Gildas : « des exemples plus variés ») : une semaine allégée juste avant la semaine
         du bilan, puis une fin de semaine plus chargée. Ancré sur le lundi de la semaine du bilan, pas sur le jour
         de l'onboarding (sinon, ouvert un lundi : 7 jours sur 7 trop haut). Donne 5 jours dans sa zone, 2 sous sa
         zone, et une forme mêlée (frais, équilibré, un jour fatigué). */
      const duration = p ? Math.round(60 * (i >= bw - 9 && i < bw - 2 ? 0.35 : 1) * (i >= bw + 3 && i < bw + 6 ? 1.45 : 1)) : 60;
      sessions.push({ id: `ex-${i}`, date, name: p ? null : k % 2 === 0 ? "Force" : "Volume", notes: p?.notes ?? null, rpe, target_difficulty: hard ? Math.max(target, 8) : target + adj, duration, done: true, created_at: `${date}T06:00:00.000Z` });
    }
  }
  const lastWeek = addDays(today, -7);
  const b = computeBilan({ period: periodFor(opts?.all ? "all" : "week", lastWeek, start), today, signupAt, sessions, checkins, tests: [] });
  /* 08/12 (Gildas) : sans « L'app avait-elle raison ? », qui n'a pas de sens avant d'avoir suivi l'app. */
  return { ...b, slides: b.slides.filter(x => x.kind !== "conseils") };
}

/* Bilan de la visite (12/12, Gildas) : charge, forme (fitness et fatigue), régularité, puis ses leviers (ce qu'il a
   coché au point forme). */
/* Programme pas encore prêt : deux séances types de sa famille de sport, pour que la récup parle quand même de son sport. */
const PROG_BY_FAM: Record<string, { notes: string; target: number }[]> = {
  endurance: [{ notes: "Fractionné — 6×800 m à 3'50/km", target: 8 }, { notes: "Footing — 45 min", target: 4 }, { notes: "Sortie longue — 1 h 15", target: 6 }],
  collectif: [{ notes: "Sprints — 8×30 m\nSquat sauté — 4×5 à 40 kg", target: 8 }, { notes: "Back squat — 4×5 à 90 kg\nFentes — 3×8", target: 6 }, { notes: "Footing — 30 min", target: 4 }],
  force: [{ notes: "Back squat — 5×5 à 110 kg\nDéveloppé couché — 4×6 à 80 kg", target: 8 }, { notes: "Soulevé de terre — 3×5 à 130 kg", target: 6 }, { notes: "Tractions — 4×8\nDips — 3×10", target: 5 }],
};
export function tourBilan(today: string, days: number[], behaviors: string[] | null | undefined, programIn: { notes: string; target: number }[], fam?: string): Bilan {
  const program = programIn.length ? programIn : PROG_BY_FAM[fam ?? ""] ?? PROG_BY_FAM.force;
  const b = exampleBilan(today, days, { behaviors, program });
  /* Les écrans appris sur tout l'historique : la semaine n'en garde que 2, la récup y passerait à la trappe. */
  const all = exampleBilan(today, days, { behaviors, program, all: true });
  const ticked = behaviors ?? [];
  const pick = (k: BilanSlide["kind"]) => b.slides.find(s => s.kind === k) ?? all.slides.find(s => s.kind === k);
  /* Tes leviers : en tête ce qu'il a coché qui pèse (sinon ce qui l'aide), puis l'autre sens. */
  let lever = pick("leviers");
  if (lever?.kind === "leviers") {
    const rows = lever.rows;
    const bad = rows.find(r => r.key && ticked.includes(r.key) && !r.positive) ?? rows.find(r => !r.positive);
    const good = rows.find(r => r.key && ticked.includes(r.key) && r.positive) ?? rows.find(r => r.positive);
    const head = bad && ticked.includes(bad.key ?? "") ? [bad, good] : [good, bad];
    lever = { ...lever, rows: head.filter((r): r is NonNullable<typeof r> => !!r) };
  }
  const slides = [lever, pick("charge"), pick("fitness"), pick("regularite")].filter((x): x is BilanSlide => !!x);
  return { ...b, slides };
}
