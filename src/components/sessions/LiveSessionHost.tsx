"use client";

import { toast } from "@/lib/toast";
import { haptic } from "@/lib/native";
import { useCallback, useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type { Session } from "@/types";
import type { ExerciseAttachments } from "@/types";
import {
  OPEN_LIVE_SESSION, LIVE_SESSION_CHANGED, fetchLiveSession, liveElapsedMs, formatChrono,
  togglePauseLiveSession, notifyLiveChanged,
} from "@/lib/liveSession";
import { notifyOnboardingProgressSoon } from "@/lib/onboardingProgress";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { isOffline, rememberLive, updateOwnSession } from "@/lib/offlineSessions";
import {
  logFor, applyFeel, rewriteLineFor, restSecOf, valueTxt, activeCount, sessionPct, sessionSummary,
  fmtNum, paceTxt, FEEL_LABEL, FEEL_ORDER, stepBadge, restorePlan, replayFeels, linePct, type Feel, type LineLog, type LiveSets,
} from "@/lib/liveSets";
import { parseLine } from "@/lib/exerciseParser";
import { flyToken } from "@/lib/flyToken";
import { chargeColor } from "@/lib/ringColors";
import { OPEN_PRIMING } from "@/lib/onboardingProgress";
import { markPrimingSource } from "@/lib/primingSource";

const mmss = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;

function replaceNonEmptyLine(notes: string, idx: number, text: string): string {
  let k = -1;
  return notes.split("\n").map(l => { if (l.trim()) { k++; if (k === idx) return text; } return l; }).join("\n");
}

function cellValue(log: LineLog, v: number): string {
  if (log.kind === "pace") return paceTxt(v);
  if (log.kind === "reps") return String(v);
  if (log.kind === "count") return log.work ?? "";
  if (log.kind === "pct") return `${fmtNum(v)}%`;
  return fmtNum(v);
}

const ExerciseBlockEditor = dynamic(() => import("@/components/sessions/ExerciseBlockEditor"));
import { DemoHero, heroSrcOf, THUMB_FILTER } from "@/components/sessions/ExerciseDemo";
import { validDecision } from "@/lib/autoregDecisionRecord";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

const ic = (d: React.ReactNode) => <svg width={20} height={20} viewBox="0 0 20 20" fill="none" stroke={CLR.ink} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>;
const MENU_ICON = {
  edit: ic(<path d="M4 14.5V16h1.5l8.6-8.6-1.5-1.5zM13.6 4.9l1.5 1.5 1.2-1.2-1.5-1.5z" />),
  cam: ic(<><rect x="2.5" y="5.5" width="11" height="9" rx="2" /><path d="M13.5 9l4-2.5v7l-4-2.5" /></>),
  msg: ic(<path d="M3.5 4.5h13v9h-8l-3.5 3v-3h-1.5z" />),
  test: ic(<path d="M7.5 2.5h5M8.5 2.5v5l-4.5 8a1.3 1.3 0 0 0 1.1 2h9.8a1.3 1.3 0 0 0 1.1-2l-4.5-8v-5" />),
  pause: ic(<path d="M7.5 5v10M12.5 5v10" />),
  stop: <svg width={20} height={20} viewBox="0 0 20 20" aria-hidden="true"><rect x="5" y="5" width="10" height="10" rx="2" fill={CLR.danger} /></svg>,
};
const CompleteModal = dynamic(() => import("@/components/sessions/CompleteModal"));

/* Séance en direct (2026-10-02, POC seance-live) — monté une fois dans le layout (app), côté sportif.
   - Barre "En cours" au-dessus de la navigation sur toutes les pages, tant qu'une séance tourne.
   - Écran plein : chrono, un exercice à la fois en grand (ExerciseBlockEditor en mode focus : mêmes
     tokens, médias, commentaires, tests), Terminer avec la durée du chrono pré-remplie.
   Démarrer/Reprendre viennent des cartes séance via openLiveSession() (lib/liveSession). */
export default function LiveSessionHost({ userId, userName, elite = true }: { userId: string; userName: string; elite?: boolean }) {
  const supabase = useRef(createClient()).current;
  const router = useRouter();
  const pathname = usePathname();
  const { isMd } = useBreakpoint();
  const [live, setLive] = useState<Session | null>(null);
  const [open, setOpen] = useState(false);
  const [idx, setIdx] = useState(0);
  const [completing, setCompleting] = useState(false);
  const [stopAsk, setStopAsk] = useState<null | "choice" | "confirmCancel">(null);
  const [, setTick] = useState(0);
  const notesTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [editorRev, setEditorRev] = useState(0);
  const [feelToast, setFeelToast] = useState<{ text: string; feel: Feel; idx: number; elite?: boolean; undo: { notes: string; ls: LiveSets | null } } | null>(null);
  /* Gratuit : ce qu'Elite aurait fait de la suite, montré flouté dans les cases jusqu'au tap suivant. */
  const [elitePreview, setElitePreview] = useState<{ idx: number; log: LineLog } | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /* Jauge de ressenti : toucher OU glisser, comme le point forme et l'effort de fin de séance ; la
     réponse est validée au relâchement. */
  const [feelDrag, setFeelDrag] = useState<number | null>(null);
  /* Série déjà faite dont on corrige le ressenti (tap sur sa case). */
  const [editSet, setEditSet] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState<null | "all" | "media" | "comments" | "test">(null);
  /* La réponse reste affichée sur la jauge un court instant seulement (10/11, Gildas : « trop long ») ;
     le toast et son Annuler gardent leurs 4 s. */
  const [feelFlash, setFeelFlash] = useState<{ feel: Feel; idx: number } | null>(null);
  const flashTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feelBarRef = useRef<HTMLDivElement>(null);
  const feelDragging = useRef(false);


  const refresh = useCallback(async () => {
    const s = await fetchLiveSession(supabase, userId);
    setLive(s);
    if (!s) setOpen(false);
    return s;
  }, [supabase, userId]);

  useEffect(() => { refresh(); }, [refresh, pathname]);
  useEffect(() => {
    const onChanged = () => { refresh(); };
    const onOpen = async () => { const s = await refresh(); if (s) { setIdx(0); setOpen(true); } };
    window.addEventListener(LIVE_SESSION_CHANGED, onChanged);
    window.addEventListener(OPEN_LIVE_SESSION, onOpen);
    const onVis = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener(LIVE_SESSION_CHANGED, onChanged);
      window.removeEventListener(OPEN_LIVE_SESSION, onOpen);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, [refresh]);

  // Chrono affiché : recalculé chaque seconde depuis la base (jamais un compteur local qui dérive).
  useEffect(() => {
    if (!live) return;
    const t = setInterval(() => setTick(x => x + 1), 1000);
    return () => clearInterval(t);
  }, [live]);

  // Écran allumé pendant la séance (refusé sans bruit si le navigateur ne le permet pas).
  useEffect(() => {
    if (!open) return;
    let lock: { release: () => Promise<void> } | null = null;
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then(l => { lock = l; }).catch(() => {});
    return () => { lock?.release().catch(() => {}); };
  }, [open]);

  if (!live) return null;

  const lines = (live.notes ?? "").split("\n").filter(l => l.trim());
  const safeIdx = Math.min(idx, Math.max(0, lines.length - 1));
  const chrono = formatChrono(liveElapsedMs(live));
  const paused = !!live.paused_at;
  const ls: LiveSets = live.live_sets ?? { v: 1, lines: {} };
  const curLine = lines[safeIdx];
  const log = curLine ? logFor(curLine, ls.lines[String(safeIdx)]) : null;
  const nSets = log ? activeCount(log) : 0;
  const tracking = !!log && log.done < nSets;
  const rest = ls.rest ?? null;
  const restElapsed = rest ? Math.max(0, (Date.now() - Date.parse(rest.at)) / 1000) : 0;
  const restLeft = rest && rest.sec != null ? rest.sec - restElapsed : null;


  /* Un tap = une écriture (notes + journal ensemble), mise en file d'attente sans réseau. */
  function commit(patch: { notes?: string; live_sets: LiveSets | null }) {
    if (notesTimer.current) { clearTimeout(notesTimer.current); notesTimer.current = null; }
    const base = live!;
    const next = { ...base, ...patch } as Session;
    setLive(next);
    rememberLive(next);
    const full = { notes: patch.notes ?? base.notes, live_sets: patch.live_sets };
    updateOwnSession(supabase, base, full).then(s => { if (!s) toast("Série non enregistrée. Réessaie dans un instant."); });
  }

  function tapFeel(feel: Feel, from: HTMLElement) {
    if (!log || !curLine || log.done >= nSets) return;
    let out = applyFeel(log, feel, sessionPct(ls));
    // Gratuit : la mesure est notée, la décision (ajuster la suite) reste Elite.
    const wouldMove = out.step !== 0;
    const preview = !elite && wouldMove ? out.log : null;
    if (!elite) out = { log: { ...log, feels: out.log.feels, done: out.log.done, skipped: false }, capped: out.capped, msg: "", step: elite ? out.step : 0 };
    setElitePreview(preview ? { idx: safeIdx, log: preview } : null);
    let newLine = rewriteLineFor(curLine, out.log);
    const moved = out.log.cut !== log.cut || out.log.vals.some((v, i) => v !== log.vals[i]);
    // Ligne trop libre pour être réécrite sans abîmer le texte : ressenti noté, suite inchangée.
    let frozen = false;
    if (moved && newLine === curLine) {
      out = { log: { ...log, feels: out.log.feels, done: out.log.done, skipped: false }, capped: null, msg: "", step: 0 };
      newLine = curLine;
      frozen = true;
    }
    const nl: LineLog = { ...out.log, key: newLine };
    const nd = nl.done;
    const pn = activeCount(nl);
    const nextTxt = nd < pn
      ? `série ${nd + 1}${nl.kind === "count" ? "" : ` à ${valueTxt(nl, nl.vals[nd])}`}`
      : safeIdx < lines.length - 1 ? "exercice suivant" : null;
    const newLs: LiveSets = {
      v: 1, lines: { ...ls.lines, [String(safeIdx)]: nl },
      rest: nextTxt ? { at: new Date().toISOString(), sec: restSecOf(curLine), next: nextTxt } : null,
    };
    const notes = live!.notes ?? "";
    const newNotes = newLine === curLine ? notes : replaceNonEmptyLine(notes, safeIdx, newLine);
    let tail = "";
    if (preview) tail = ". Elite ajusterait la suite pour toi.";
    else if (frozen) tail = " · noté, la ligne reste comme écrite";
    else if (out.capped === "ex") tail = " · plafond de l'exercice atteint, suite inchangée";
    else if (out.capped === "session") tail = " · plafond de la séance atteint, suite inchangée";
    else if (out.msg) tail = ` · ${out.msg}`;
    else if (feel !== "prevu" && nd < pn) tail = ` · suite à ${valueTxt(nl, nl.vals[nd])}`;
    haptic("light");
    commit({ notes: newNotes, live_sets: newLs });
    if (newNotes !== notes) setEditorRev(r => r + 1);
    const t = { text: `Série ${nd} faite · ${FEEL_LABEL[feel]}${tail}`, feel, idx: safeIdx, elite: !!preview, undo: { notes, ls: live!.live_sets ?? null } };
    /* Badge qui part du bloc tapé et se pose sur la série suivante, comme l'ajustement de l'anneau
       (flyToken). La case est relue après le remontage de l'éditeur. */
    const flyStep = preview ? applyFeel(log, feel, sessionPct(ls)).step : out.step;
    const badge = !frozen && nd < pn ? stepBadge(preview ?? nl, flyStep) : null;
    if (badge) {
      const color = flyStep > 0 ? CLR.success : CLR.accent;
      window.setTimeout(() => {
        const to = document.querySelector(`[data-live-set="${nd}"]`);
        if (to) flyToken(from, to, badge, color, "center", !!preview);
      }, 90);
    }
    setFeelToast(t);
    setFeelFlash({ feel, idx: safeIdx });
    if (flashTimer.current) clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFeelFlash(null), 900);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setFeelToast(cur => (cur === t ? null : cur)), 4000);
  }

  /* Gratuit : l'écran d'offre s'ouvre sur l'étape « Ajuste » ; la séance se réduit pour le laisser voir. */
  function tryElite() {
    setFeelToast(null);
    setOpen(false);
    markPrimingSource("decision");
    window.dispatchEvent(new CustomEvent(OPEN_PRIMING, { detail: { source: "live_sets" } }));
  }

  function correctFeel(k: number, feel: Feel) {
    setEditSet(null);
    if (!log || !curLine || k >= log.done) return;
    const feels = [...log.feels];
    feels[k] = feel;
    const othersPct = sessionPct(ls) - linePct(log);
    // Gratuit : le ressenti est corrigé, la suite ne bouge pas (la décision reste Elite).
    const replayed = elite ? replayFeels(log, feels, othersPct) : { ...log, feels };
    let newLine = rewriteLineFor(curLine, replayed);
    const moved = replayed.cut !== log.cut || replayed.vals.some((v, i) => v !== log.vals[i]);
    const nl: LineLog = moved && newLine === curLine ? { ...log, feels } : { ...replayed, key: newLine };
    if (moved && newLine === curLine) newLine = curLine;
    const notes = live!.notes ?? "";
    commit({ notes: newLine === curLine ? notes : replaceNonEmptyLine(notes, safeIdx, newLine), live_sets: { ...ls, lines: { ...ls.lines, [String(safeIdx)]: nl } } });
    if (newLine !== curLine) setEditorRev(r => r + 1);
    haptic("light");
    toast(`Série ${k + 1} corrigée · ${FEEL_LABEL[feel]}`);
  }

  function undoFeel() {
    if (!feelToast) return;
    const u = feelToast.undo;
    setFeelToast(null);
    commit({ notes: u.notes, live_sets: u.ls });
    setEditorRev(r => r + 1);
  }

  function setRest(r: LiveSets["rest"]) { commit({ live_sets: { ...ls, rest: r } }); }

  function go(j: number) {
    setElitePreview(null);
    setEditSet(null);
    if (j > safeIdx && log && log.done < nSets && !log.skipped) {
      commit({ live_sets: { ...ls, lines: { ...ls.lines, [String(safeIdx)]: { ...log, skipped: true } } } });
    }
    setIdx(j);
  }

  const leftCount = log ? nSets - log.done : 0;
  const editFeel = editSet != null && log ? log.feels[editSet] ?? null : null;
  const shownFeel = feelDrag != null ? FEEL_ORDER[feelDrag] : feelFlash && feelFlash.idx === safeIdx ? feelFlash.feel : editFeel;
  const feelIdxAt = (clientX: number) => {
    const r = feelBarRef.current!.getBoundingClientRect();
    return Math.max(0, Math.min(FEEL_ORDER.length - 1, Math.floor(((clientX - r.left) / r.width) * FEEL_ORDER.length)));
  };
  const releaseFeel = (i: number) => {
    setFeelDrag(null);
    if (editSet != null) { correctFeel(editSet, FEEL_ORDER[i]); return; }
    const el = feelBarRef.current?.children[i] as HTMLElement | undefined;
    if (el) tapFeel(FEEL_ORDER[i], el);
  };
  /* Séance en direct v6 (09/12/2026, POC XxwMJvJgipRH6igFTPPhmS) : les séries en lignes, celle en cours en
     grand sur fond blanc, le ressenti noté en mini jauge ; plus de pastilles ni de cases. */
  const exName = curLine ? parseLine(curLine).name || live.name : live.name;
  const origLines = (validDecision(live)?.original?.notes ?? "").split("\n").filter(l => l.trim());
  const whyTxt = (() => {
    if (!log || !curLine || origLines.length !== lines.length) return null;
    const o = logFor(origLines[safeIdx], undefined);
    if (!o || o.kind !== log.kind || o.kind === "count") return null;
    const a = o.vals[0], b = log.orig[0] ?? log.vals[0];
    if (a == null || b == null || a === b) return null;
    const lighter = log.kind === "pace" ? b > a : b < a;
    return { word: lighter ? "Allégé" : "Augmenté", from: cellValue(log, a), to: valueTxt(log, b) };
  })();
  const lineRest = (l: string) => { const n = parseLine(l).name; return (n && l.startsWith(n) ? l.slice(n.length) : l).trim(); };
  const nextLine = safeIdx < lines.length - 1 ? lines[safeIdx + 1] : null;
  const restShown = !!rest && rest.sec != null && restLeft != null && restLeft > 0 && editSet == null;
  const gaugeShown = !restShown && (tracking || editSet != null);
  const mono = FONT.mono;
  const setLeft = (i: number): { v: string; u: string } => {
    const r = log?.reps[i] ?? null;
    if (log && (log.kind === "load" || log.kind === "pct") && r) return { v: r, u: r.includes("+") ? "" : "reps" };
    if (log && (log.kind === "pace" || log.kind === "reps") && log.work) return { v: log.work, u: "" };
    return { v: "", u: "" };
  };
  const setMain = (v: number): { v: string; u: string } => {
    if (!log) return { v: "", u: "" };
    if (log.kind === "load") return { v: fmtNum(v), u: "kg" };
    if (log.kind === "pct") return { v: fmtNum(v), u: "%" };
    if (log.kind === "reps") return { v: String(v), u: v > 1 ? "reps" : "rep" };
    if (log.kind === "pace") return { v: paceTxt(v), u: "/km" };
    return { v: log.work ?? "Série", u: "" };
  };
  const miniGauge = (f: Feel | null) => {
    const k = f ? FEEL_ORDER.indexOf(f) : -1;
    return (
      <span role="img" aria-label={f ? FEEL_LABEL[f] : "Ressenti non noté"} style={{ display: "inline-flex", alignItems: "flex-end", gap: 2, height: 18 }}>
        {FEEL_ORDER.map((x, j) => <i key={x} style={{ width: 5, height: 6 + j * 3, borderRadius: RADIUS.chip, background: j === k ? "#fff" : "rgba(255,255,255,.2)", display: "block" }} />)}
      </span>
    );
  };
  const setRows = log ? (
    <div style={{ margin: "14px 14px 0", display: "flex", flexDirection: "column", gap: 2 }}>
      {log.vals.map((v, i) => {
        const removed = i >= nSets;
        const isDone = !removed && i < log.done;
        const skip = !removed && !!log.skipped && i >= log.done;
        const cur = !removed && i === log.done && !skip && !restShown;
        const o = log.orig[i];
        const changed = o != null && v !== o;
        const pv = elitePreview && elitePreview.idx === safeIdx && i >= log.done ? elitePreview.log : null;
        const teased = !!pv && (i >= activeCount(pv) || pv.vals[i] !== v);
        const left = setLeft(i);
        const main = setMain(teased && pv && i < activeCount(pv) ? pv.vals[i] : v);
        const big = cur ? 30 : 20;
        const dim = cur ? CLR.muted : "rgba(255,255,255,.5)";
        const valColor = isDone ? "rgba(255,255,255,.55)" : undefined;
        const editable = isDone;
        return (
          <div key={i} data-live-set={i}
            role={editable ? "button" : undefined} tabIndex={editable ? 0 : undefined}
            onClick={editable ? () => setEditSet(editSet === i ? null : i) : undefined}
            onKeyDown={editable ? e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setEditSet(editSet === i ? null : i); } } : undefined}
            aria-label={`Série ${i + 1}, ${valueTxt(log, v)}${removed ? ", retirée" : skip ? ", non notée" : isDone ? ", faite" : cur ? ", en cours" : ", à faire"}${changed ? ", ajustée" : ""}`}
            style={{
              display: "grid", gridTemplateColumns: "30px minmax(0,1fr) minmax(0,1fr) auto", gap: 8, alignItems: "center",
              padding: cur ? "14px 12px" : "10px 12px", borderRadius: RADIUS.block,
              background: cur ? "#fff" : "transparent", color: cur ? CLR.ink : "#fff",
              boxShadow: cur ? "0 14px 30px rgba(0,0,0,.35)" : editSet === i ? `inset 0 0 0 2px ${CLR.accentLight}` : "none",
              opacity: removed ? 0.35 : !isDone && !cur && !(restShown && i === log.done) ? 0.5 : 1,
              textDecoration: removed ? "line-through" : undefined,
              cursor: editable ? "pointer" : undefined,
              transition: "background .2s ease, padding .2s ease, opacity .2s ease",
            }}>
            <span style={{ fontFamily: mono, fontSize: FS.base, fontWeight: FW.bold, color: cur ? CLR.accent : "rgba(255,255,255,.45)" }}>{i + 1}</span>
            <b style={{ fontFamily: mono, fontSize: big, fontWeight: FW.bold, letterSpacing: LS.tight, whiteSpace: "nowrap", color: valColor, overflow: "hidden", textOverflow: "ellipsis" }}>
              {left.v}{left.u && <small style={{ fontFamily: "inherit", fontSize: FS.sm, fontWeight: FW.bold, color: dim, marginLeft: 4, letterSpacing: 0 }}>{left.u}</small>}
            </b>
            <b style={{ fontFamily: mono, fontSize: big, fontWeight: FW.bold, letterSpacing: LS.tight, whiteSpace: "nowrap", color: valColor, filter: teased ? "blur(4px)" : undefined, userSelect: teased ? "none" : undefined }}>
              {changed && !isDone && <s style={{ fontSize: FS.base, fontWeight: FW.semibold, color: cur ? CLR.subtle : "rgba(255,255,255,.4)", marginRight: 6 }}>{cellValue(log, o!)}</s>}
              {main.v}{main.u && <small style={{ fontSize: FS.sm, fontWeight: FW.bold, color: dim, marginLeft: 4, letterSpacing: 0 }}>{main.u}</small>}
            </b>
            <span style={{ fontSize: FS.base, fontWeight: FW.bold, color: "rgba(255,255,255,.55)", whiteSpace: "nowrap" }}>
              {isDone ? miniGauge(log.feels[i] ?? null) : skip ? "–" : teased ? "Elite" : removed ? "✕" : ""}
            </span>
          </div>
        );
      })}
    </div>
  ) : null;


  function saveNotes(text: string) {
    setLive(prev => prev ? { ...prev, notes: text } : prev);
    if (notesTimer.current) clearTimeout(notesTimer.current);
    const id = live!.id;
    const base = live!;
    notesTimer.current = setTimeout(async () => {
      // Hors ligne : mis en attente, envoyé au retour du réseau (updateOwnSession).
      const s = await updateOwnSession(supabase, { ...base, id }, { notes: text });
      if (s) rememberLive(s);
    }, 600);
  }
  async function saveMedia(media: Record<string, ExerciseAttachments>) {
    setLive(prev => prev ? { ...prev, exercise_media: media } : prev);
    const { error } = await supabase.from("sessions").update({ exercise_media: media }).eq("id", live!.id);
    if (error) console.error("[live] médias", error);
  }
  async function togglePause() {
    const s = await togglePauseLiveSession(supabase, live!);
    if (s) setLive(s);
  }
  async function finish(data: { rpe: number; duration: number }) {
    if (notesTimer.current) clearTimeout(notesTimer.current);
    const saved = await updateOwnSession(supabase, live!, { done: true, ...data, notes: live!.notes, paused_at: null });
    // Échec réel (31/10) : message, fenêtre gardée, pas d'écran de résultat (avant : retour muet puis résultat affiché).
    if (!saved) { toast("Séance non enregistrée. Réessaie dans un instant."); return false; }
    haptic("success");
    notifyOnboardingProgressSoon();
    rememberLive(null);
    setCompleting(false);
    setOpen(false);
    setLive(null);
    notifyLiveChanged();
    if (!isOffline()) router.refresh();
  }

  /* Annuler la séance en cours : le chrono est effacé, la séance redevient "Prévu", rien n'est compté.
     Les exercices modifiés pendant la séance restent tels quels. */
  async function cancelLive() {
    if (notesTimer.current) clearTimeout(notesTimer.current);
    // Les ajustements série par série sont retirés ; les retouches à la main restent.
    const notes = restorePlan(live!.notes ?? "", live!.live_sets);
    const saved = await updateOwnSession(supabase, live!, { started_at: null, paused_at: null, paused_ms: 0, notes, live_sets: null });
    if (!saved) return;
    rememberLive(null);
    setStopAsk(null);
    setOpen(false);
    setLive(null);
    notifyLiveChanged();
    if (!isOffline()) router.refresh();
  }

  const arrowBtn = (disabled: boolean): React.CSSProperties => ({
    width: 50, height: 50, borderRadius: RADIUS.block, border: "1px solid rgba(255,255,255,.16)", background: "rgba(255,255,255,.08)",
    color: "#fff", fontSize: FS["3xl"], cursor: disabled ? "default" : "pointer", opacity: disabled ? 0.3 : 1, flexShrink: 0,
  });

  return (
    <>
      {!open && (
        <button
          onClick={() => { setIdx(0); setOpen(true); }}
          style={{
            position: "fixed", left: "50%", transform: "translateX(-50%)", zIndex: 2147482990,
            bottom: "calc(124px + env(safe-area-inset-bottom,0px))", width: isMd ? "min(640px,calc(100vw - 28px))" : "min(440px,calc(100vw - 24px))",
            display: "flex", alignItems: "center", gap: 10, padding: "12px 18px", borderRadius: RADIUS.pill, border: "none", cursor: "pointer",
            background: "#fff", color: CLR.ink, boxShadow: "0 12px 30px rgba(0,0,0,.35)", textAlign: "left", fontFamily: "inherit",
          }}
        >
          <span style={{ width: 9, height: 9, borderRadius: "50%", background: paused ? "#f59e0b" : CLR.accent, flexShrink: 0, animation: paused ? undefined : "livePulse 1.4s infinite" }} />
          <span style={{ flex: 1, minWidth: 0, fontWeight: FW.heavy, fontSize: FS.md, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{live.name}</span>
          <span style={{ fontFamily: FONT.mono, fontWeight: FW.bold, fontSize: FS.md, color: CLR.accent, fontVariantNumeric: "tabular-nums" }}>{chrono}</span>
          <span style={{ fontSize: FS.base, fontWeight: FW.heavy, color: CLR.accent, whiteSpace: "nowrap" }}>Reprendre ›</span>
        </button>
      )}

      {open && (
        <div style={{ position: "fixed", inset: 0, zIndex: 2147483050, background: CLR.night, color: "#fff", display: "flex", flexDirection: "column" }}>
          <div style={{ width: "100%", maxWidth: 640, margin: "0 auto", flex: 1, display: "flex", flexDirection: "column", minHeight: 0 }}>
            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", paddingBottom: 12 }}>
              <div style={{ position: "relative" }}>
                <DemoHero text={curLine ?? ""} height={`calc(env(safe-area-inset-top,0px) + ${restShown ? 188 : 214}px)`} demoTop="calc(env(safe-area-inset-top,0px) + 70px)">
                  {lines.length > 0 && (
                    <>
                      <div style={{ fontSize: FS.base, fontWeight: FW.bold, color: "rgba(255,255,255,.75)" }}>Exercice {safeIdx + 1} sur {lines.length}</div>
                      <h2 style={{ margin: "3px 0 0", fontSize: FS["7xl"], fontWeight: FW.black, letterSpacing: LS.tighter, lineHeight: 1.02, display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{exName}</h2>
                    </>
                  )}
                </DemoHero>
                <div style={{ position: "absolute", top: "calc(env(safe-area-inset-top,0px) + 8px)", left: 12, right: 12, display: "flex", alignItems: "center", justifyContent: "space-between", zIndex: 2 }}>
                  <button onClick={() => setOpen(false)} aria-label="Réduire la séance" style={{ width: 38, height: 38, borderRadius: "50%", border: "none", background: "rgba(0,0,0,.4)", color: "#fff", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}>
                    <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
                  </button>
                  <span aria-label={paused ? `Séance en pause, ${chrono}` : `Durée de séance ${chrono}`} style={{ fontFamily: mono, fontSize: FS.xl, fontWeight: FW.bold, letterSpacing: LS.wide, fontVariantNumeric: "tabular-nums", color: paused ? "#fbbf24" : "#fff" }}>
                    {paused ? `Pause · ${chrono}` : chrono}
                  </span>
                  <button onClick={() => setMenu(true)} aria-label="Plus d'actions" style={{ height: 34, minWidth: 44, padding: "0 13px", borderRadius: RADIUS.pill, border: "1px solid rgba(255,255,255,.25)", background: "rgba(0,0,0,.4)", color: "#fff", fontSize: FS.xl, fontWeight: FW.heavy, cursor: "pointer", lineHeight: 1 }}>⋯</button>
                </div>
                {lines.length > 1 && (
                  <div style={{ position: "absolute", top: "calc(env(safe-area-inset-top,0px) + 50px)", left: 16, right: 16, display: "flex", gap: 4, zIndex: 2 }}>
                    {lines.map((_, i) => {
                      const part = i === safeIdx && log && nSets ? Math.round((Math.min(log.done, nSets) / nSets) * 100) : 0;
                      const bg = i < safeIdx ? "#fff" : i === safeIdx ? `linear-gradient(90deg,#fff ${Math.max(part, 8)}%,rgba(255,255,255,.25) ${Math.max(part, 8)}%)` : "rgba(255,255,255,.25)";
                      return (
                        <button key={i} onClick={() => go(i)} aria-label={`Exercice ${i + 1}`} aria-current={i === safeIdx ? "step" : undefined}
                          style={{ flex: 1, height: 15, padding: "6px 0", border: "none", background: "none", cursor: "pointer" }}>
                          <span style={{ display: "block", height: 3, borderRadius: RADIUS.pill, background: bg }} />
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {whyTxt && (
                <div style={{ margin: "8px 20px 0", fontSize: FS.md, color: "rgba(255,255,255,.6)" }}>
                  <b style={{ color: CLR.accentPale, fontWeight: FW.bold }}>{whyTxt.word} : {whyTxt.from} → {whyTxt.to}</b>
                </div>
              )}
              {curLine && !log && lineRest(curLine) && (
                <div style={{ margin: "8px 20px 0", fontFamily: mono, fontSize: FS["2xl"], fontWeight: FW.bold, lineHeight: 1.45, color: "rgba(255,255,255,.9)", whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{lineRest(curLine)}</div>
              )}
              {setRows}
              {lines.length === 0 && (
                <div style={{ margin: "16px 16px 0", ["--exl-text" as string]: "#fff", ["--exl-muted" as string]: "rgba(255,255,255,.6)", ["--exl-line" as string]: "rgba(255,255,255,.16)", ["--exl-ghost" as string]: "rgba(255,255,255,.10)" }}>
                  <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.7)", marginBottom: 10 }}>Pas encore d&apos;exercice : ajoute-les ici, ils s&apos;enregistrent dans la séance.</div>
                  <button onClick={() => setSheet("all")} style={{ height: 46, padding: "0 18px", borderRadius: RADIUS.block, border: "1px solid rgba(255,255,255,.4)", background: "rgba(255,255,255,.08)", color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>+ Ajouter des exercices</button>
                </div>
              )}
            </div>

            <div style={{ flexShrink: 0, padding: "16px 16px calc(20px + env(safe-area-inset-bottom,0px))", background: `linear-gradient(${alpha(CLR.night, 0)},${CLR.night} 24%)` }}>
              {feelToast && (
                <div role="status" style={{ marginBottom: 16, display: "flex", alignItems: "center", gap: 10, padding: "10px 16px", borderRadius: feelToast.elite ? RADIUS.block : RADIUS.pill, background: "#fff", color: CLR.ink, boxShadow: "0 12px 30px rgba(0,0,0,.35)" }}>
                  <span style={{ flex: 1, minWidth: 0, fontSize: FS.md, fontWeight: FW.bold }}>{feelToast.text}</span>
                  {feelToast.elite ? (
                    <button onClick={tryElite} style={{ border: "none", background: "none", padding: "4px 2px", color: CLR.accent, fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>Essayer Elite</button>
                  ) : (
                    <button onClick={undoFeel} style={{ border: "none", background: "none", padding: "4px 2px", color: CLR.accent, fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>Annuler</button>
                  )}
                </div>
              )}

              {restShown ? (
                <div style={{ textAlign: "center" }}>
                  <div style={{ fontSize: FS.md, fontWeight: FW.bold, color: "rgba(255,255,255,.6)" }}>Récup · ensuite {rest!.next}</div>
                  <div style={{ fontFamily: mono, fontSize: FS.d4, fontWeight: FW.bold, lineHeight: 1, letterSpacing: LS.tighter, margin: "6px 0 12px", fontVariantNumeric: "tabular-nums" }}>{mmss(Math.ceil(restLeft!))}</div>
                  <div style={{ height: 6, borderRadius: RADIUS.pill, background: "rgba(255,255,255,.12)", overflow: "hidden" }}>
                    <i style={{ display: "block", height: "100%", width: `${Math.max(0, Math.min(100, (restLeft! / Math.max(1, rest!.sec!)) * 100))}%`, background: "#fff", borderRadius: RADIUS.pill, transition: "width 1s linear" }} />
                  </div>
                  <div style={{ display: "flex", justifyContent: "center", gap: 8, marginTop: 14 }}>
                    <button onClick={() => setRest({ ...rest!, sec: (rest!.sec ?? 0) + 30 })} style={{ height: 44, padding: "0 18px", borderRadius: RADIUS.pill, border: "none", background: "rgba(255,255,255,.08)", color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>+30 s</button>
                    <button onClick={() => setRest(null)} style={{ height: 44, padding: "0 18px", borderRadius: RADIUS.pill, border: "none", background: "rgba(255,255,255,.08)", color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>Passer</button>
                  </div>
                </div>
              ) : gaugeShown ? (
                <>
                  {rest && rest.sec == null && editSet == null && (
                    <div style={{ textAlign: "center", fontFamily: mono, fontSize: FS.sm, fontWeight: FW.bold, color: "rgba(255,255,255,.55)", marginBottom: 6, fontVariantNumeric: "tabular-nums" }}>Repos libre · {mmss(restElapsed)}</div>
                  )}
                  <div style={{ textAlign: "center", fontSize: FS.lg, fontWeight: FW.heavy, marginBottom: 10 }}>
                    {editSet != null && feelDrag == null
                      ? <>Série {editSet + 1} : corrige ton ressenti</>
                      : shownFeel ? FEEL_LABEL[shownFeel] : <>Série {log!.done + 1} : comment c&apos;était ?</>}
                  </div>
                  <div ref={feelBarRef} role="slider" tabIndex={0} aria-label="Ressenti de la série"
                    aria-valuemin={1} aria-valuemax={5} aria-valuenow={shownFeel ? FEEL_ORDER.indexOf(shownFeel) + 1 : undefined}
                    aria-valuetext={shownFeel ? FEEL_LABEL[shownFeel] : undefined}
                    onPointerDown={e => { feelDragging.current = true; try { e.currentTarget.setPointerCapture(e.pointerId); } catch { /* ignore */ } setFeelDrag(feelIdxAt(e.clientX)); haptic("light"); }}
                    onPointerMove={e => { if (!feelDragging.current) return; const i = feelIdxAt(e.clientX); if (i !== feelDrag) { setFeelDrag(i); haptic("light"); } }}
                    onPointerUp={e => { if (!feelDragging.current) return; feelDragging.current = false; releaseFeel(feelDrag ?? feelIdxAt(e.clientX)); }}
                    onPointerCancel={() => { feelDragging.current = false; setFeelDrag(null); }}
                    onKeyDown={e => {
                      const c = feelDrag ?? 2;
                      if (e.key === "ArrowLeft") { e.preventDefault(); setFeelDrag(Math.max(0, c - 1)); }
                      else if (e.key === "ArrowRight") { e.preventDefault(); setFeelDrag(Math.min(4, c + 1)); }
                      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); releaseFeel(c); }
                    }}
                    style={{ display: "grid", gridTemplateColumns: "repeat(5,minmax(0,1fr))", gap: 6, alignItems: "end", height: 70, touchAction: "none", userSelect: "none", WebkitUserSelect: "none", cursor: "pointer", outline: "none" }}>
                    {FEEL_ORDER.map((f, k) => {
                      const sel = shownFeel ? FEEL_ORDER.indexOf(shownFeel) : -1;
                      const filled = sel >= 0 && k <= sel;
                      const col = chargeColor(0.15 + 0.85 * (k / 4));
                      const hint = sel < 0 && f === "prevu";
                      return (
                        <span key={f} aria-hidden="true"
                          style={{ height: 30 + k * 9, borderRadius: RADIUS.control, boxSizing: "border-box",
                            transition: "background .12s ease, transform .12s ease, border-color .12s ease",
                            border: hint ? "1.5px dashed rgba(255,255,255,.75)" : `1px solid ${filled ? col : "rgba(255,255,255,.16)"}`,
                            background: filled ? col : "rgba(255,255,255,.09)",
                            boxShadow: k === sel ? "0 0 0 2px #fff" : "none", transform: k === sel ? "scaleY(1.06)" : "none", transformOrigin: "bottom" }} />
                      );
                    })}
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr auto 1fr", marginTop: 8, fontFamily: mono, fontSize: FS["2xs"], fontWeight: FW.bold, letterSpacing: LS.wide, textTransform: "uppercase", color: "rgba(255,255,255,.55)" }}>
                    <span>+ facile</span><span style={{ color: "rgba(255,255,255,.85)" }}>Comme prévu</span><span style={{ textAlign: "right" }}>+ dur</span>
                  </div>
                  {editSet != null && (
                    <button onClick={() => setEditSet(null)} style={{ display: "block", margin: "8px auto 0", border: "none", background: "none", padding: "6px 10px", color: "rgba(255,255,255,.75)", fontSize: FS.base, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>
                      Ne rien changer
                    </button>
                  )}
                </>
              ) : (
                <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                  <button onClick={() => go(Math.max(0, safeIdx - 1))} disabled={safeIdx === 0} aria-label="Exercice précédent" style={arrowBtn(safeIdx === 0)}>‹</button>
                  {safeIdx < lines.length - 1 ? (
                    <button onClick={() => go(Math.min(lines.length - 1, safeIdx + 1))} style={{ ...buttonStyle("primary", "lg"), flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>
                      Exercice suivant →
                    </button>
                  ) : (
                    <button onClick={() => setCompleting(true)} style={{ ...buttonStyle("primary", "lg"), flex: 1 }}>
                      Terminer la séance
                    </button>
                  )}
                </div>
              )}

              {nextLine && (gaugeShown || restShown) && (
                <button onClick={() => go(safeIdx + 1)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 10, marginTop: 14, padding: "12px 0 0", border: "none", borderTop: "1px solid rgba(255,255,255,.08)", background: "none", color: "rgba(255,255,255,.6)", fontSize: FS.md, cursor: "pointer", fontFamily: "inherit", textAlign: "left" }}>
                  {heroSrcOf(nextLine) && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={heroSrcOf(nextLine)!} alt="" style={{ width: 32, height: 32, borderRadius: RADIUS.control, objectFit: "cover", filter: THUMB_FILTER, flexShrink: 0 }} />
                  )}
                  <span style={{ flex: 1, minWidth: 0, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                    Ensuite · <b style={{ color: "#fff" }}>{parseLine(nextLine).name || nextLine}</b> {lineRest(nextLine)}
                  </span>
                  <span aria-hidden="true" style={{ color: "rgba(255,255,255,.45)" }}>›</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {open && menu && (
        <div onClick={() => setMenu(false)} style={{ position: "fixed", inset: 0, zIndex: 2147483060, background: "rgba(0,0,0,.55)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 640, background: "#fff", color: CLR.ink, borderRadius: "26px 26px 0 0", padding: "10px 18px calc(24px + env(safe-area-inset-bottom,0px))", animation: "modalIn .18s cubic-bezier(0.2,0,0,1)" }}>
            <span aria-hidden="true" style={{ display: "block", width: 40, height: 5, borderRadius: RADIUS.chip, background: CLR.lineStrong, margin: "0 auto 10px" }} />
            {([
              ...(lines.length ? [
                { k: "all", icon: MENU_ICON.edit, t: "Modifier la séance", s: "Exercices, séries, charges" },
                { k: "media", icon: MENU_ICON.cam, t: "Filmer ma série", s: "Ta vidéo, jointe à l'exercice" },
                { k: "comments", icon: MENU_ICON.msg, t: "Commentaire", s: "Sur cet exercice" },
                { k: "test", icon: MENU_ICON.test, t: "Noter un test", s: "Le résultat compte dans tes tests" },
              ] : []),
              { k: "pause", icon: MENU_ICON.pause, t: paused ? "Reprendre le chrono" : "Mettre en pause", s: "" },
              { k: "stop", icon: MENU_ICON.stop, t: "Arrêter la séance", s: "" },
            ] as { k: string; icon: React.ReactNode; t: string; s: string }[]).map((it, n) => (
              <button key={it.k} onClick={() => {
                setMenu(false);
                if (it.k === "pause") togglePause();
                else if (it.k === "stop") setStopAsk("choice");
                else setSheet(it.k as "all" | "media" | "comments" | "test");
              }} style={{ width: "100%", display: "grid", gridTemplateColumns: "40px minmax(0,1fr)", gap: 12, alignItems: "center", padding: "11px 0", border: "none", borderTop: n ? "1px solid rgba(0,0,0,.08)" : "none", background: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: "inherit" }}>
                <span style={{ width: 40, height: 40, borderRadius: RADIUS.control, background: CLR.page, display: "grid", placeItems: "center" }}>{it.icon}</span>
                <span>
                  <b style={{ display: "block", fontSize: FS.xl, color: it.k === "stop" ? CLR.danger : undefined }}>{it.t}</b>
                  {it.s && <span style={{ fontSize: FS.base, color: CLR.text2 }}>{it.s}</span>}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {open && sheet && (
        <div style={{ position: "fixed", inset: 0, zIndex: 2147483070, background: "rgba(0,0,0,.5)", display: "flex", justifyContent: "center" }}>
          <div style={{ width: "100%", maxWidth: 640, background: "#fff", color: CLR.ink, display: "flex", flexDirection: "column", overflow: "hidden", marginTop: "env(safe-area-inset-top,0px)", borderRadius: "24px 24px 0 0", animation: "modalIn .18s cubic-bezier(0.2,0,0,1)" }}>
            <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "22px 22px 12px", overscrollBehavior: "contain" }}>
              <div style={{ fontSize: FS["5xl"], fontWeight: FW.heavy, letterSpacing: LS.tight, marginBottom: 12 }}>{sheet === "all" ? live.name : exName}</div>
              <ExerciseBlockEditor
                key={`${live.id}-${sheet}-${editorRev}`}
                value={live.notes ?? ""}
                onChange={saveNotes}
                authorRole="athlete"
                authorName={userName}
                initialMedia={live.exercise_media}
                onMediaChange={saveMedia}
                sessionDate={live.date}
                {...(sheet !== "all" && lines.length ? { focusIndex: safeIdx, focusAction: sheet } : {})}
              />
            </div>
            <div style={{ flexShrink: 0, padding: "14px 22px calc(20px + env(safe-area-inset-bottom,0px))", borderTop: "1px solid rgba(0,0,0,.08)" }}>
              <button onClick={() => setSheet(null)} style={{ width: "100%", height: 46, borderRadius: RADIUS.block, border: "1px solid rgba(0,0,0,.12)", background: "#fff", color: CLR.text2, fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button>
            </div>
          </div>
        </div>
      )}

      {open && stopAsk && (
        <div onClick={() => setStopAsk(null)} style={{ position: "fixed", inset: 0, zIndex: 2147483060, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
          <div onClick={e => e.stopPropagation()} style={{ width: "100%", maxWidth: 480, background: "#fff", color: CLR.ink, borderRadius: "24px 24px 0 0", padding: "22px 18px calc(22px + env(safe-area-inset-bottom,0px))" }}>
            {stopAsk === "choice" ? (
              <>
                <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, marginBottom: 4 }}>Arrêter la séance</div>
                <div style={{ fontSize: FS.base, color: CLR.text2, marginBottom: 16 }}>Si tu annules, les séries ajustées reviennent comme prévu. Tes autres modifications d&apos;exercices restent.</div>
                <button onClick={() => { setStopAsk(null); setCompleting(true); }} style={{ ...buttonStyle("primary", "lg", { full: true }), marginBottom: 8 }}>
                  Terminer et enregistrer
                </button>
                <button onClick={() => setStopAsk("confirmCancel")} style={{ width: "100%", height: 48, borderRadius: RADIUS.block, border: "1px solid rgba(0,0,0,.12)", cursor: "pointer", background: "#fff", color: CLR.danger, fontSize: FS.md, fontWeight: FW.heavy, marginBottom: 6 }}>
                  Annuler la séance en cours
                </button>
                <button onClick={() => setStopAsk(null)} style={{ width: "100%", height: 40, border: "none", background: "none", color: CLR.text2, fontSize: FS.base, fontWeight: FW.bold, cursor: "pointer" }}>Continuer la séance</button>
              </>
            ) : (
              <>
                <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, marginBottom: 4 }}>Annuler la séance en cours ?</div>
                <div style={{ fontSize: FS.base, color: CLR.text2, marginBottom: 16 }}>Le chrono est effacé, la séance redevient « Prévu » et les séries ajustées reviennent comme prévu. Rien n&apos;est compté dans ta charge.</div>
                <button onClick={cancelLive} style={{ width: "100%", height: 50, borderRadius: RADIUS.block, border: "none", cursor: "pointer", color: "#fff", fontSize: FS.lg, fontWeight: FW.heavy, background: CLR.danger, marginBottom: 8 }}>
                  Oui, annuler la séance
                </button>
                <button onClick={() => setStopAsk("choice")} style={{ width: "100%", height: 44, borderRadius: RADIUS.block, border: "1px solid rgba(0,0,0,.12)", background: "#fff", color: CLR.ink, fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer" }}>Retour</button>
              </>
            )}
          </div>
        </div>
      )}

      {completing && (
        <CompleteModal session={live} onSave={finish} onClose={() => setCompleting(false)}
          summary={sessionSummary(lines, live.live_sets, l => parseLine(l).name)} />
      )}
    </>
  );
}
