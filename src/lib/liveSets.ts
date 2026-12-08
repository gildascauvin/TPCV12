import { parseLine, type ParsedLine } from "@/lib/exerciseParser";

/* Ressenti par série en séance en direct (2026-11-09, POC canvas 3HwFYueK858LbGciExihYm).
   Un tap après chaque série = série validée + ressenti + repos ; la suite de l'exercice s'ajuste.
   La ligne de notes est réécrite avec le prévu restant (elle reste la source de vérité) ; le journal
   `sessions.live_sets` garde le prévu d'origine, les ressentis et le repos en cours. */

export type Feel = "tfacile" | "facile" | "prevu" | "dur" | "tdur";
export type SetKind = "load" | "pct" | "reps" | "pace" | "count";

export interface LineLog {
  key: string;
  kind: SetKind;
  orig: (number | null)[];
  vals: number[];
  reps: (string | null)[];
  work?: string;
  /* Séries comptées par un mot (« 5 reps@90% », « 3 séries ») : la réécriture change ce nombre. */
  countWord?: boolean;
  /* Texte de la ligne avant le 1er tap : remis tel quel si la séance est annulée. */
  src?: string;
  feels: (Feel | null)[];
  done: number;
  net: number;
  cut: number;
  skipped?: boolean;
}

export interface LiveSets {
  v: 1;
  lines: Record<string, LineLog>;
  rest?: { at: string; sec: number | null; next: string } | null;
}

export const FEEL_LABEL: Record<Feel, string> = { tfacile: "Beaucoup plus facile", facile: "Plus facile", prevu: "Comme prévu", dur: "Plus dur", tdur: "Beaucoup plus dur" };
export const FEEL_ORDER: Feel[] = ["tfacile", "facile", "prevu", "dur", "tdur"];
/* « Beaucoup » = 2 crans (09/11, jauge à 5 niveaux). */
const FEEL_STEP: Record<Feel, number> = { tfacile: 2, facile: 1, prevu: 0, dur: -1, tdur: -2 };
const EX_CAP = 2;
const SESSION_CAP_PCT = 10;
const UP_PCT = 2.5;
const DOWN_PCT = 5;

export const fmtNum = (n: number) => String(Math.round(n * 100) / 100).replace(".", ",");
export const paceTxt = (s: number) => `${Math.floor(s / 60)}'${String(Math.round(s % 60)).padStart(2, "0")}`;

function workTxt(p: ParsedLine): string | undefined {
  const s = p.schemes[0];
  if (!s) return undefined;
  if (s.dist != null) return s.unit === "km" ? `${fmtNum(s.dist)}km` : `${fmtNum(s.dist)}m`;
  if (s.sec != null) return s.sec % 60 === 0 && s.sec >= 60 ? `${s.sec / 60} min` : `${s.sec}s`;
  return undefined;
}

/* Séries lisibles sur une ligne, ou null si la ligne ne se découpe pas en séries sûres. */
const WOD_RE = /\b(for time|amrap|e\d?mom|tabata|wod|chipper)\b/i;

/* Charge écrite sans unité en fin de ligne (« Front squat 3x3 110 », 08/12/2026) : lue en kg quand elle suit
   un schéma séries × reps et qu'aucune autre charge ni % n'est écrit. */
function patchBareLoad(line: string): string | null {
  const p = parseLine(line);
  if (!p.ok || p.pct != null) return null;
  const bare = p.toks.filter(t => t.k === "bare");
  if (bare.length !== 1) return null;
  const b = bare[0];
  const v = parseFloat(b.src.replace(",", "."));
  if (!(v >= 20 && v <= 500)) return null;
  if (p.toks.some(t => t.start > b.start)) return null;
  if (!p.toks.some(t => t.k === "scheme" && t.end <= b.start)) return null;
  if (p.toks.some(t => t.k === "load" || t.k === "atload" || /kg/i.test(t.src))) return null;
  return line.slice(0, b.end) + "kg" + line.slice(b.end);
}

function extract(line: string): Omit<LineLog, "key" | "feels" | "done" | "net" | "cut" | "orig"> | null {
  const fixed = patchBareLoad(line);
  if (fixed) return extract(fixed);
  const p = parseLine(line);
  if (!p.ok || p.kind !== "full" || p.ambiguous || p.header || p.otm || WOD_RE.test(line)) return null;
  // Nombre nu ou multiplicateur isolé = lecture incertaine ; tours = circuit, pas des séries.
  // Deux exercices sur une ligne (« Tractions 4×5 + Dips 3×8 ») : pas de séries communes.
  const firstTok = p.toks.length ? Math.min(...p.toks.map(t => t.start)) : line.length;
  // Complexe d'haltéro (« 3x(1+1) Hang snatch + snatch ») : le « + » relie les mouvements d'un même complexe.
  if (!p.toks.some(t => t.k === "complex") && /\s\+\s/.test(line.slice(firstTok))) return null;
  if (p.toks.some(t => t.k === "bare" || t.k === "mult" || t.k === "otm" || t.k === "interval" || (t.k === "series" && /tour|round/i.test(t.src)))) return null;
  const word = p.toks.filter(t => t.k === "series" || t.k === "reps");
  if (word.length === 1 && !p.toks.some(t => t.k === "scheme" || t.k === "complex" || t.k === "load" || t.k === "atload")) {
    const n = parseInt(word[0].src, 10);
    const pctTok = p.toks.find(t => t.k === "pct");
    const distTok = p.toks.find(t => t.k === "dist" || t.k === "time");
    if (n >= 1 && n <= 20 && (word[0].k === "series" || pctTok || distTok)) {
      const work = pctTok ? pctTok.src.replace(/^@\s*/, "").replace(/\s+/g, "") : distTok ? distTok.src.replace(/\s+/g, "") : undefined;
      return { kind: "count", vals: Array(n).fill(1), reps: Array(n).fill(null), work, countWord: true };
    }
    return null;
  }
  if (p.pct != null) {
    if (p.entries.length) return null;
    const pctToks = p.toks.filter(t => t.k === "pct");
    const sch = p.schemes;
    if (!sch.length || pctToks.length !== sch.length || sch.some(s => !s.sets)) return null;
    const vals: number[] = [];
    const reps: (string | null)[] = [];
    for (let i = 0; i < sch.length; i++) {
      const v = parseFloat((pctToks[i].src.match(/\d+(?:[.,]\d+)?/)?.[0] ?? "").replace(",", "."));
      if (!v) return null;
      const r = sch[i].reps ?? (sch[i].sec != null || sch[i].dist != null ? null : undefined);
      if (r === undefined) return null;
      for (let k = 0; k < sch[i].sets!; k++) { vals.push(v); reps.push(r); }
    }
    if (vals.length > 20) return null;
    return { kind: "pct", vals, reps, work: workTxt(p) };
  }
  if (p.entries.length) {
    if (!p.toks.some(t => t.k === "load" || t.k === "atload" || ((t.k === "scheme" || t.k === "mult") && /kg/i.test(t.src)))) return null;
    const vals: number[] = [];
    const reps: (string | null)[] = [];
    for (const e of p.entries) for (let i = 0; i < e.n; i++) { vals.push(e.load); reps.push(e.item.scheme?.reps ?? null); }
    if (vals.length < 1 || vals.length > 20) return null;
    return { kind: "load", vals, reps };
  }
  const sch = p.schemes.filter(s => s.sets != null && s.sets > 0);
  if (!sch.length || sch.length !== p.schemes.length) return null;
  const total = sch.reduce((a, s) => a + (s.sets ?? 0), 0);
  if (total < 1 || total > 20) return null;
  const paces = p.extras.filter(x => x.k === "pace" && x.sec);
  if (paces.length === sch.length && sch.every(s => s.sec != null || s.dist != null)) {
    const vals: number[] = [];
    sch.forEach((s, i) => { for (let k = 0; k < (s.sets ?? 0); k++) vals.push(paces[i].sec!); });
    return { kind: "pace", vals, reps: vals.map(() => null), work: workTxt(p) };
  }
  if (paces.length) return null;
  if (sch.every(s => s.reps && /^\d+$/.test(s.reps) && s.dist == null && s.sec == null)) {
    const vals: number[] = [];
    sch.forEach(s => { for (let k = 0; k < (s.sets ?? 0); k++) vals.push(parseInt(s.reps!, 10)); });
    return { kind: "reps", vals, reps: vals.map(() => null) };
  }
  if (sch.length === 1 && (sch[0].dist != null || sch[0].sec != null)) {
    const v = sch[0].dist ?? sch[0].sec!;
    return { kind: "count", vals: Array(total).fill(v), reps: Array(total).fill(null), work: workTxt(p) };
  }
  return null;
}

export function restSecOf(line: string): number | null {
  const m = line.match(/\b(?:r[ée]cup(?:[ée]ration)?|repos|rest)\s*:?\s*(\d+(?:[.,]\d+)?)\s*(min|mn|['’]|s\b|sec|")?\s*(\d{1,2})?(?!\s*-)/i);
  if (!m) return null;
  const v = parseFloat(m[1].replace(",", "."));
  const unit = (m[2] ?? "").toLowerCase();
  if (/^(min|mn|'|’)$/.test(unit)) return Math.round(v * 60) + (m[3] ? parseInt(m[3], 10) : 0);
  if (/^(s|sec|")$/.test(unit)) return Math.round(v);
  return null;
}

/* Journal d'une ligne : celui enregistré s'il correspond encore au texte, sinon reconstruit depuis
   le texte (modifié à la main pendant la séance) en gardant les séries déjà faites. */
export function logFor(line: string, saved: LineLog | undefined): LineLog | null {
  if (saved && saved.key === line) return saved;
  const x = extract(line);
  if (!x) return null;
  const done = Math.min(saved?.done ?? 0, x.vals.length);
  const vals = saved ? [...saved.vals.slice(0, done), ...x.vals.slice(done)] : x.vals;
  const orig = saved ? [...saved.orig.slice(0, done), ...x.vals.slice(done)] : x.vals.slice();
  return {
    key: line, kind: x.kind, vals, orig, reps: x.reps, work: x.work, countWord: x.countWord, src: line,
    feels: saved ? saved.feels.slice(0, done) : [], done, net: saved?.net ?? 0, cut: 0, skipped: saved?.skipped,
  };
}

export const activeCount = (l: LineLog) => l.vals.length - l.cut;

function scaleLoad(v: number, up: boolean): number {
  const step = v < 20 ? 1 : 2.5;
  const target = Math.round((v * (1 + (up ? UP_PCT : -DOWN_PCT) / 100)) / step) * step;
  const out = up ? Math.max(target, v + step) : Math.min(target, v - step);
  return out > 0 ? Math.round(out * 100) / 100 : v;
}

const pctOfNet = (net: number) => (net > 0 ? net * UP_PCT : net * DOWN_PCT);
export function sessionPct(ls: LiveSets | null | undefined): number {
  return Object.values(ls?.lines ?? {}).reduce((a, l) => a + pctOfNet(l.net), 0);
}

export type FeelOutcome = { log: LineLog; capped: "ex" | "session" | null; msg: string; step: number };

export function applyFeel(log: LineLog, feel: Feel, sessPct: number): FeelOutcome {
  const n = activeCount(log);
  if (log.done >= n) return { log, capped: null, msg: "", step: 0 };
  const nd = log.done + 1;
  const feels = [...log.feels.slice(0, log.done), feel];
  const base: LineLog = { ...log, feels, done: nd, skipped: false };
  const want = FEEL_STEP[feel];
  if (want === 0) return { log: base, capped: null, msg: "", step: 0 };
  // Plafond par exercice : « beaucoup » n'avance que d'un cran s'il n'en reste qu'un.
  const step = Math.max(-EX_CAP, Math.min(EX_CAP, log.net + want)) - log.net;
  if (step === 0) return { log: base, capped: "ex", msg: "", step: 0 };
  if (Math.abs(sessPct + (step > 0 ? UP_PCT * step : DOWN_PCT * step)) > SESSION_CAP_PCT) return { log: base, capped: "session", msg: "", step: 0 };
  if (nd >= n) return { log: base, capped: null, msg: "", step: 0 };

  if (log.kind === "count") {
    if (step > 0) {
      if (log.cut > 0) return { log: { ...base, cut: log.cut - 1, net: log.net + 1 }, capped: null, msg: "une série rendue", step: 1 };
      return { log: base, capped: null, msg: "on garde le volume prévu", step: 0 };
    }
    if (n - nd >= 1 && n > 2) return { log: { ...base, cut: log.cut + 1, net: log.net - 1 }, capped: null, msg: "une série en moins", step: -1 };
    return { log: base, capped: null, msg: "", step: 0 };
  }
  const vals = log.vals.map((v, i) => {
    if (i < nd) return v;
    if (log.kind === "pace") return Math.max(60, v + (step > 0 ? -5 * step : -10 * step));
    if (log.kind === "reps") return Math.max(1, v + step);
    let w = v;
    for (let k = 0; k < Math.abs(step); k++) {
      if (log.kind === "pct") {
        const t = Math.round(w * (1 + (step > 0 ? UP_PCT : -DOWN_PCT) / 100));
        w = Math.max(1, step > 0 ? Math.max(t, w + 1) : Math.min(t, w - 1));
      } else w = scaleLoad(w, step > 0);
    }
    return w;
  });
  return { log: { ...base, vals, net: log.net + step }, capped: null, msg: "", step };
}

/* Texte du badge qui vole jusqu'à la série suivante (même grammaire que l'ajustement de l'anneau). */
export function stepBadge(log: LineLog, step: number): string | null {
  if (!step) return null;
  const a = Math.abs(step), up = step > 0;
  if (log.kind === "count") return `${up ? "+" : "−"}1 série`;
  if (log.kind === "reps") return `${up ? "+" : "−"}${a} rep${a > 1 ? "s" : ""}`;
  if (log.kind === "pace") return up ? `−${5 * a} s` : `+${10 * a} s`;
  return up ? `+${fmtNum(UP_PCT * a)} %` : `−${fmtNum(DOWN_PCT * a)} %`;
}

export function valueTxt(log: LineLog, v: number): string {
  if (log.kind === "pace") return `${paceTxt(v)}/km`;
  if (log.kind === "reps") return `${v} rep${v > 1 ? "s" : ""}`;
  if (log.kind === "count") return log.work ?? "";
  if (log.kind === "pct") return `${fmtNum(v)} %`;
  return `${fmtNum(v)} kg`;
}

function groups(log: LineLog, upto: number) {
  const out: { n: number; v: number; reps: string | null }[] = [];
  for (let i = 0; i < upto; i++) {
    const g = out[out.length - 1];
    if (g && g.v === log.vals[i] && g.reps === (log.reps[i] ?? null)) g.n++;
    else out.push({ n: 1, v: log.vals[i], reps: log.reps[i] ?? null });
  }
  return out;
}

function volumeText(log: LineLog): string {
  const n = activeCount(log);
  if (log.kind === "count") return `${n}x${log.work}`;
  const gs = groups(log, n);
  if (log.kind === "reps") return gs.map(g => `${g.n}x${g.v}`).join(" ");
  if (log.kind === "pace") return gs.map(g => `${g.n}x${log.work} ${paceTxt(g.v)}/km`).join(", ");
  if (log.kind === "pct") return gs.map(g => `${g.n}x${g.reps ?? log.work}@${fmtNum(g.v)}%`).join(", ");
  return gs.map(g => {
    if (g.reps == null) return g.n > 1 ? `${g.n}x${fmtNum(g.v)}kg` : `${fmtNum(g.v)}kg`;
    const r = /^\d+$/.test(g.reps) ? g.reps : `(${g.reps})`;
    return `${g.n}x${r} ${fmtNum(g.v)}kg`;
  }).join(log.reps.some(r => r != null) ? ", " : " ");
}

const VOLUME_TOKS = new Set(["complex", "scheme", "series", "count", "reps", "time", "dist", "load", "atload", "mult", "interval", "pace", "bare", "pct"]);

/* Réécrit la partie volume de la ligne. Si le texte obtenu ne se relit pas exactement en ces séries,
   la ligne reste telle quelle (le journal garde la vérité). */
export function rewriteLineFor(line: string, log: LineLog): string {
  // Rien n'a bougé : le texte du coach reste tel quel (pas de « kg » ajouté ni de liste réécrite).
  if (sameVals(line, log)) return line;
  const fixed = patchBareLoad(line);
  if (fixed) {
    const out = rewriteLineFor(fixed, log);
    return out === fixed ? line : out;
  }
  const full = rewriteVolume(line, log);
  if (full !== line || log.kind !== "load") return full;
  return rewriteLoadList(line, log) ?? line;
}

const sameVals = (next: string, log: LineLog) => {
  const check = extract(next);
  const n = activeCount(log);
  return !!check && check.kind === log.kind && check.vals.length === n && check.vals.every((v, i) => Math.abs(v - log.vals[i]) <= 0.01);
};

/* Montée de charge écrite charge par charge (« 3x1 Pause Snatch 60kg 65kg 70kg », « Snatch 8x1(75kg -95kg)
   3x75kg 2x80kg 90kg ») : seule la liste des charges est réécrite, au même format, le reste de la ligne
   (volume de tête, parenthèses) ne bouge pas. 10/11 : ces lignes restaient figées. */
function rewriteLoadList(line: string, log: LineLog): string | null {
  const p = parseLine(line);
  // « 2x77.5 » sans unité au milieu d'une liste de charges : des reps décimales n'existent pas, c'est une charge.
  const isLoad = (t: { k: string; src: string }) => t.k === "load" || t.k === "atload" || ((t.k === "scheme" || t.k === "mult" || t.k === "series") && (/kg/i.test(t.src) || /[x×]\s*\d+[.,]\d+\s*$/i.test(t.src)));
  // La plage annoncée (« 90kg - 112,5kg ») reste telle quelle : seules les charges par série sont réécrites.
  const rangeToks = new Set(p.schemes.flatMap(sc => [...(sc.range ?? []), ...sc.items.filter(x => x.rangeStart || x.rangeEnd)].map(x => x.ref?.t)).filter(Boolean));
  const toks = p.toks.filter(t => isLoad(t) && !rangeToks.has(t));
  if (!toks.length) return null;
  const start = Math.min(...toks.map(t => t.start)), end = Math.max(...toks.map(t => t.end));
  if (p.toks.some(t => !isLoad(t) && t.start >= start && t.end <= end)) return null;
  let between = line.slice(start, end);
  for (const t of [...toks].sort((x, y) => y.start - x.start)) between = between.slice(0, t.start - start) + between.slice(t.end - start);
  if (!/^[\s,;·/]*$/.test(between)) return null;
  const n = activeCount(log);
  // Même écriture que le coach : « 3x75kg 2x80kg » s'il groupait déjà, sinon une charge par série
  // (« 60kg 62,5kg 62,5kg » : « 2x62,5kg » derrière « 3x10 » se lirait comme des répétitions).
  const grouped = toks.some(t => t.k !== "load" && t.k !== "atload");
  const parts: string[] = [];
  for (let i = 0; i < n;) {
    let j = i;
    while (grouped && j + 1 < n && log.vals[j + 1] === log.vals[i]) j++;
    const c = j - i + 1;
    parts.push(c > 1 ? `${c}x${fmtNum(log.vals[i])}kg` : `${fmtNum(log.vals[i])}kg`);
    i = j + 1;
  }
  const next = line.slice(0, start) + parts.join(" ") + line.slice(end);
  return sameVals(next, log) ? next : null;
}

function rewriteVolume(line: string, log: LineLog): string {
  const p = parseLine(line);
  if (log.countWord) {
    const t = p.toks.find(x => x.k === "series" || x.k === "reps");
    if (!t) return line;
    const n = activeCount(log);
    let src = t.src.replace(/^\d+/, String(n));
    src = n > 1 ? src.replace(/\b(rep|série|serie|essai|tentative)\b/i, "$1s") : src.replace(/\b(rep|série|serie|essai|tentative)s\b/i, "$1");
    const next = line.slice(0, t.start) + src + line.slice(t.end);
    const check = extract(next);
    return check && check.kind === "count" && check.vals.length === n ? next : line;
  }
  const toks = p.toks.filter(t => VOLUME_TOKS.has(t.k));
  if (!toks.length) return line;
  const start = Math.min(...toks.map(t => t.start));
  const end = Math.max(...toks.map(t => t.end));
  if (p.toks.some(t => !VOLUME_TOKS.has(t.k) && t.start > start && t.end < end)) return line;
  // Entre les nombres, seulement des séparateurs : sinon on effacerait du texte du coach.
  let between = line.slice(start, end);
  for (const t of [...toks].sort((a, b) => b.start - a.start)) between = between.slice(0, t.start - start) + between.slice(t.end - start);
  if (!/^[\s,;·/@à]*$/i.test(between)) return line;
  const after = line.slice(end);
  const next = (line.slice(0, start) + volumeText(log) + (/^[A-Za-zÀ-ÿ\d]/.test(after) ? " " : "") + after).replace(/\s{2,}/g, " ");
  const check = extract(next);
  const n = activeCount(log);
  if (!check || check.kind !== log.kind || check.vals.length !== n || check.vals.some((v, i) => Math.abs(v - log.vals[i]) > 0.01)) return line;
  return next;
}

export function changedCount(log: LineLog): number {
  return log.vals.filter((v, i) => i < activeCount(log) && log.orig[i] != null && v !== log.orig[i]).length + log.cut;
}

/* Synthèse en mots pour la fenêtre Terminer. */
export function sessionSummary(lines: string[], ls: LiveSets | null | undefined, nameOf: (line: string) => string): string | null {
  if (!ls) return null;
  const up: string[] = [], down: string[] = [], skipped: string[] = [];
  lines.forEach((line, i) => {
    const l = ls.lines[String(i)];
    if (!l) return;
    const name = nameOf(l.key || line).toLowerCase();
    if (l.net > 0) up.push(name);
    else if (l.net < 0) down.push(name);
    const left = activeCount(l) - l.done;
    if (l.skipped && left > 0) skipped.push(name);
  });
  const parts: string[] = [];
  if (up.length) parts.push(`${up.join(", ")} monté${up.length > 1 ? "s" : ""}`);
  if (down.length) parts.push(`${down.join(", ")} allégé${down.length > 1 ? "s" : ""}`);
  let s = parts.length ? `Ajustée en séance : ${parts.join(" ; ")}.` : "";
  if (skipped.length) s += `${s ? " " : ""}Séries non notées : ${skipped.join(", ")}.`;
  return s || null;
}

/* Annuler la séance : chaque ligne ajustée par les taps (et pas retouchée à la main depuis) reprend
   son texte d'avant la séance. */
export function restorePlan(notes: string, ls: LiveSets | null | undefined): string {
  if (!ls) return notes;
  let k = -1;
  return notes.split("\n").map(raw => {
    if (!raw.trim()) return raw;
    k++;
    const l = ls.lines[String(k)];
    if (!l || l.key !== raw.trim() && l.key !== raw) return raw;
    if (l.src) return l.src;
    if (l.orig.some(v => v == null)) return raw;
    return rewriteLineFor(raw, { ...l, vals: l.orig as number[], cut: 0 });
  }).join("\n");
}

/* Corriger un ressenti déjà donné (10/11) : on rejoue tous les ressentis de l'exercice depuis le prévu,
   pour que la suite soit celle qu'on aurait eue en répondant juste dès le départ. `othersPct` = la part
   de la séance prise par les autres exercices (plafond ±10 %). */
export function replayFeels(log: LineLog, feels: (Feel | null)[], othersPct: number): LineLog {
  let r: LineLog = { ...log, vals: log.vals.map((v, i) => log.orig[i] ?? v), cut: 0, net: 0, done: 0, feels: [] };
  for (let j = 0; j < log.done; j++) {
    const f = feels[j];
    if (!f) { r = { ...r, done: j + 1, feels: [...r.feels, null] }; continue; }
    r = applyFeel(r, f, othersPct + pctOfNet(r.net)).log;
  }
  return { ...r, skipped: log.skipped };
}

export const linePct = (log: LineLog) => pctOfNet(log.net);
