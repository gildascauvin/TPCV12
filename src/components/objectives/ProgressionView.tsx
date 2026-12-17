"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { defById, fmtValue, MAX_OBJECTIVES, type ObjectiveData, type ObjectiveItem } from "@/lib/objectives";
import { objectiveTrajectory } from "@/lib/objectiveTrajectory";
import ObjectiveTrajectory from "@/components/objectives/ObjectiveTrajectory";
import { objectivePhoto, OBJECTIVE_UNFOLLOW, OBJECTIVES_CHANGED, OBJECTIVE_PLAN, OBJECTIVE_TEST_CANCELLED } from "@/components/objectives/ObjectivesHub";
import { plannedTestDates, type TestPlan } from "@/lib/objectivePlan";
import { METRIC_DISPLAY, type MetricKey } from "@/lib/testNorms";
import type { PathState } from "@/lib/trainingPath";
import DestinationSheet from "@/components/objectives/DestinationSheet";
import { toast } from "@/lib/toast";
import ProgressionCurve from "@/components/objectives/ProgressionCurve";
import type { ConseilsData } from "@/lib/conseilsData";
import type { Progression } from "@/lib/progressionCurve";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";

/* Onglet Objectifs (P4, 30/11/2026, spec « Écran Objectifs » de Gildas + carte « v2 » du canevas) :
   « où ça me mène ? ». Tes objectifs épinglés (3 au plus) en grandes cartes, comme les cartes de la
   bibliothèque, avec leur courbe dedans ; une place libre « + Suivre un test » ouvre le catalogue (la feuille).
   Une seule action par carte : la retirer. Aucun statut, aucune étape, aucune légende hors « Objectif ».
   Courbe (spec) : départ v0 = test de départ ; cible c = celle de prod (gain de la définition, chiffre non
   affiché) ; tendance passée lissée par les tests ; rythme r = étapes faites ÷ étapes attendues (plafonné à 1) ;
   arrivée A = v0 + (c − v0) × (0,5 + 0,5 r) ; projection du dernier test au jour du test en e·(2−e) ;
   marge ±16 % de l'écart avec 0-1 test, ±8 % à partir de 2, étroite (35 %) jusqu'à aujourd'hui puis qui s'ouvre. */

const FR_M = ["JANV.", "FÉVR.", "MARS", "AVR.", "MAI", "JUIN", "JUIL.", "AOÛT", "SEPT.", "OCT.", "NOV.", "DÉC."];
const axisLabel = (s: string) => { const d = new Date(`${s}T12:00:00`); return `${d.getDate()} ${FR_M[d.getMonth()]}`; };
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const daysTo = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const MONO = FONT.mono;
type Card = {
  it: ObjectiveItem; label: string; unit: string; photo: string; metric: MetricKey | null;
  /** Le test vient du Programme (30/11) : prochain test prévu, ou rien. */
  plan: TestPlan | null; days: number | null;
  best: number | null; newRecord: boolean; chart: React.ReactElement | null;
};

export default function ProgressionView({ items, sport, data, path, progression = null, progressionTrack = null, since, analytics = null, onOpenAnalysis, onOpenMetric, onOpenBilan, onCollapse, tests, who }: {
  items: ObjectiveItem[]; sport: string | null; data: ObjectiveData; path: PathState | null; paid: boolean;
  /** Onglet du sportif (02/12) : la courbe générale remplace les cartes ; les objectifs restent dans la feuille. */
  progression?: Progression | null;
  progressionTrack?: Progression | null;
  /** Jour d'inscription : l'« avant » en stagnation sur la courbe (04/12). */
  since?: string;
  /** Tuiles Récup / Charge (16/12) : statuts du jour choisi (GET /api/conseils). */
  analytics?: ConseilsData | null;
  /** Tap sur une tuile : l'analyse de prod en pleine page. Absent = tuiles en lecture seule. */
  onOpenAnalysis?: (k: "recup" | "charge") => void;
  onOpenMetric?: (metric: string) => void; onOpenBilan?: (monday: string) => void; onUnlock?: () => void; onCollapse?: () => void; tests?: React.ReactNode; light?: boolean;
  /** Vue coach : prénom du sportif (3e personne). */
  who?: string;
}) {
  /* Aucun objectif : la feuille (le catalogue) est ouverte d'emblée (30/11). */
  /* Sportif (15/12, Gildas : « des feuilles partout ») : la feuille des objectifs est fermée, un bouton l'ouvre. */
  const [open, setOpen] = useState(items.length === 0 && !progression);
  const [sel, setSel] = useState(0);
  const [removed, setRemoved] = useState<string[]>([]);
  /* Objectifs vivants : ceux de la page, puis chaque ajout ou retrait fait dans la feuille, sans attendre le serveur. */
  const [live, setLive] = useState<ObjectiveItem[]>(items);
  useEffect(() => { setLive(items); }, [items]);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ items: ObjectiveItem[] }>).detail; if (d?.items) { setLive(d.items); setRemoved([]); } };
    window.addEventListener(OBJECTIVES_CHANGED, on);
    return () => window.removeEventListener(OBJECTIVES_CHANGED, on);
  }, []);
  /* Test annulé dans la fiche : la carte perd sa date tout de suite (avant la relecture du serveur). */
  const [hiddenTests, setHiddenTests] = useState<string[]>([]);
  useEffect(() => {
    const on = (e: Event) => { const d = (e as CustomEvent<{ id: string; restore?: boolean }>).detail; if (!d?.id) return; setHiddenTests(h => d.restore ? h.filter(x => x !== d.id) : [...h, d.id]); };
    window.addEventListener(OBJECTIVE_TEST_CANCELLED, on);
    return () => window.removeEventListener(OBJECTIVE_TEST_CANCELLED, on);
  }, []);
  const liveData = useMemo(() => hiddenTests.length ? { ...data, sessions: data.sessions.filter(x => !x.id || !hiddenTests.includes(x.id)) } : data, [data, hiddenTests]);
  const { isMd } = useBreakpoint();
  /* Téléphone : les cartes remplissent l'écran jusqu'à la feuille repliée (30/11 : « ça laisse un espace »).
     ≈ 100dvh − en-tête (≈ 130) − points (≈ 30) − feuille repliée (140) − marges. */
  const cardH = isMd ? 340 : "clamp(280px, calc(100dvh - 340px), 560px)";
  const scroller = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const today = todayLocal();
  const he = !!who;

  const cards: Card[] = useMemo(() => live.filter(it => !removed.includes(it.id)).map((it, idx) => {
    const def = defById(it.id, sport);
    if (!def) return null;
    const metric = def.measure.kind === "metric" ? def.measure.metric : null;
    const unit = metric ? METRIC_DISPLAY[metric]?.unit ?? "" : "";
    const t = objectiveTrajectory(def, it, liveData, today);
    const best = t?.best ?? null, newRecord = !!t?.newRecord;
    const chart = t ? <ObjectiveTrajectory t={t} unit={unit} style={{ position: "absolute", left: 0, right: 0, bottom: 4 }} /> : null;
    const plan = t?.plan ?? null;
    return { it, label: def.label, unit, photo: objectivePhoto(def, sport), metric, plan, days: plan?.next ? daysTo(today, plan.next) : null, best, newRecord, chart };
  }).filter((x): x is Card => !!x), [live, removed, sport, liveData, today, path]);

  /* Plus d'« objectif suivi » (02/12, Gildas) : chaque test daté dans le Programme est un trophée. */
  /* Plus d'« objectif suivi » (02/12, Gildas) : chaque test daté dans le Programme est un trophée. */
  const trophies = useMemo(() => !progression ? [] : Array.from(plannedTestDates(liveData.sessions, today))
    .filter(([m]) => METRIC_DISPLAY[m]).map(([m, date]) => ({ id: `metric:${m}`, label: METRIC_DISPLAY[m].name, date, metric: m as string })), [progression, liveData, today]);
  const hasFree = cards.length < MAX_OBJECTIVES;
  const total = cards.length + (hasFree ? 1 : 0);
  const cur = Math.min(sel, Math.max(0, total - 1));

  function setSheet(next: boolean) {
    if (next === open) return;
    setOpen(next);
    if (!next) onCollapse?.();
  }
  function goTo(i: number) {
    setSel(i);
    if (isMd) return;
    const el = rail.current?.children[i] as HTMLElement | undefined;
    el?.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
  }
  function onScroll() {
    const r = rail.current; if (!r) return;
    const w = (r.children[0] as HTMLElement | undefined)?.offsetWidth ?? 1;
    const i = Math.max(0, Math.min(total - 1, Math.round(r.scrollLeft / (w + 12))));
    if (i !== sel) setSel(i);
  }
  function remove(c: Card) {
    setRemoved(r => [...r, c.it.id]);
    window.dispatchEvent(new CustomEvent(OBJECTIVE_UNFOLLOW, { detail: { id: c.it.id, done: (ok: boolean) => {
      if (!ok) { setRemoved(r => r.filter(x => x !== c.it.id)); toast("L'objectif n'a pas pu être retiré. Réessaie."); return; }
      toast(`${c.label} retiré de ${he ? "ses" : "tes"} objectifs`);
      onCollapse?.();
    } } }));
  }

  /* Bas de page (30/11 : « trop d'espace entre le bas des cartes et la feuille ») : sous les cartes, la page empile
     déjà .page-shell (≈120) et le fond de l'onglet (132), soit ≈ 252 px, pour une feuille repliée de 140. On ramène
     ce vide à la feuille + un souffle de 16 px. */
  return (
    <div style={{ color: "#fff", marginBottom: -96 }}>
      <style>{`
        .tpo-rail::-webkit-scrollbar{display:none}
      `}</style>

      {progression ? (
        <div style={{ margin: "6px 0 0", paddingBottom: 120 }}>
          <ProgressionCurve prog={progression} track={progressionTrack ?? undefined} wellness={data.wellness} onOpenMetric={onOpenMetric} onOpenBilan={onOpenBilan} wide={isMd} he={he} who={who} since={since}
            trophies={trophies} week={{ sessions: data.sessions as never, wellness: data.wellness, data: analytics,
              onOpenStats: onOpenAnalysis }}
            onAddTest={() => setSheet(true)} />
        </div>
      ) : <>
      {/* Mobile : carrousel. Desktop : les trois places côte à côte, il y a la place. */}
      <div ref={rail} onScroll={isMd ? undefined : onScroll} className="tpo-rail" role="list" aria-label={he ? "Ses objectifs" : "Tes objectifs"}
        style={isMd
          ? { display: "grid", gridTemplateColumns: `repeat(${MAX_OBJECTIVES}, minmax(0, 1fr))`, gap: 12, margin: "8px 0 0" }
          : { display: "flex", gap: 12, overflowX: "auto", scrollSnapType: "x mandatory", scrollbarWidth: "none", margin: "8px -16px 0", padding: "6px calc(50% - 155px) 4px" }}>
        {cards.map((c, i) => {
          const on = !isMd && i === cur;
          return (
            <div key={c.it.id} role="listitem" style={{ position: "relative", flex: isMd ? undefined : "0 0 310px", minWidth: 0, boxSizing: "border-box", scrollSnapAlign: "center", padding: 5, borderRadius: 32, border: `2px solid ${on ? "rgba(255,255,255,.92)" : "transparent"}`, transition: "border-color .25s ease" }}>
              <button type="button" onClick={() => { if (!isMd && !on) goTo(i); else if (c.metric) onOpenMetric?.(c.metric); }}
                aria-label={`${c.label}${c.best !== null ? `, record ${fmtValue(c.best, c.unit)}` : ""}${c.plan?.next ? `, test le ${axisLabel(c.plan.next).toLowerCase()}` : ""}`}
                className="tpc-press" style={{ position: "relative", display: "block", width: "100%", height: cardH, borderRadius: 26, overflow: "hidden", padding: 0, border: 0, cursor: "pointer", color: "#fff", textAlign: "left", fontFamily: "inherit", background: CLR.night }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={c.photo} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(1) contrast(1.1) brightness(.34)" }} />
                <span style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg,${alpha(CLR.night, 0.35)},${alpha(CLR.night, 0.55)} 40%,${alpha(CLR.night, 0.95)})` }} />
                <span style={{ position: "absolute", left: 18, right: 68, top: 16 }}>
                  <span style={{ display: "block", minHeight: c.metric && !c.plan?.next && !c.plan?.pending ? 30 : 14, fontFamily: MONO, fontSize: FS.xs, fontWeight: FW.bold, letterSpacing: LS.capsWide, color: c.plan?.pending && c.days === null ? CLR.accentLight : "rgba(255,255,255,.7)" }}>
                    {c.days !== null ? (c.days > 0 ? `J-${c.days}` : "JOUR J") : c.plan?.pending ? "RÉSULTAT À NOTER" : ""}
                  </span>
                  <span style={{ display: "block", fontSize: FS.lg, fontWeight: FW.heavy, marginTop: 8, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{c.label}</span>
                  <span style={{ display: "block", fontSize: FS["7xl"], fontWeight: FW.black, letterSpacing: LS.tighter, lineHeight: 1.05, marginTop: 4, fontVariantNumeric: "tabular-nums" }}>{c.best !== null ? fmtValue(c.best, c.unit) : "À tester"}</span>
                  <span style={{ display: "block", fontSize: FS.base, color: "rgba(255,255,255,.7)", marginTop: 3 }}>{(() => {
                      const parts = [c.plan?.target ? `Objectif ${fmtValue(c.plan.target, c.unit)}` : c.best !== null ? "Record à battre" : null, c.plan?.next ? `test le ${axisLabel(c.plan.next).toLowerCase()}` : null].filter(Boolean) as string[];
                      const txt = parts.join(" · ");
                      return txt ? txt.charAt(0).toUpperCase() + txt.slice(1) : "Pas encore testé";
                    })()}</span>
                </span>
                {c.chart}
              </button>
              {/* Aucun test prévu : le planifier, c'est une vraie séance dans le Programme (30/11, activation). */}
              {c.metric && !c.plan?.next && !c.plan?.pending && (
                <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(OBJECTIVE_PLAN, { detail: { metric: c.metric } }))}
                  style={{ position: "absolute", left: 21, top: 18, height: 26, padding: "0 11px", borderRadius: RADIUS.pill, border: 0, background: GRAD.cta, color: "#fff", fontFamily: "inherit", fontSize: FS.sm, fontWeight: FW.heavy, cursor: "pointer", boxShadow: SHADOW.ctaSm }}>
                  ＋ Planifier le test
                </button>
              )}
              {/* L'action de la carte : retirer l'objectif (la place se libère). */}
              <button type="button" onClick={() => remove(c)} aria-label={`Retirer ${c.label} ${he ? "de ses" : "de tes"} objectifs`} title="Retirer"
                style={{ position: "absolute", right: 19, top: 19, width: 40, height: 40, borderRadius: "50%", border: 0, background: "#fff", color: CLR.ink, display: "grid", placeItems: "center", cursor: "pointer", boxShadow: "0 6px 16px rgba(0,0,0,.35)" }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
              </button>
            </div>
          );
        })}
        {hasFree && (
          <div role="listitem" style={{ flex: isMd ? undefined : "0 0 310px", minWidth: 0, boxSizing: "border-box", scrollSnapAlign: "center", padding: 5, borderRadius: 32, border: `2px solid ${!isMd && cur === cards.length ? "rgba(255,255,255,.5)" : "transparent"}` }}>
            <button type="button" onClick={() => { goTo(cards.length); setSheet(true); }} className="tpc-press"
              style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 10, width: "100%", height: cardH, borderRadius: 26, border: "2px dashed rgba(255,255,255,.22)", background: "rgba(255,255,255,.03)", color: "rgba(255,255,255,.8)", cursor: "pointer", fontFamily: "inherit" }}>
              <span aria-hidden style={{ width: 56, height: 56, borderRadius: "50%", display: "grid", placeItems: "center", background: "rgba(255,255,255,.08)", fontSize: FS["6xl"], fontWeight: 300 }}>+</span>
              <span style={{ fontSize: FS.xl, fontWeight: FW.heavy }}>Suivre un test</span>
              <span style={{ fontSize: FS.base, color: "rgba(255,255,255,.5)" }}>{cards.length} sur {MAX_OBJECTIVES}</span>
            </button>
          </div>
        )}
      </div>
      {total > 1 && !isMd && (
        <div style={{ display: "flex", justifyContent: "center", gap: 6, marginTop: 14 }}>
          {Array.from({ length: total }).map((_, i) => (
            <button key={i} type="button" onClick={() => goTo(i)} aria-label={`Carte ${i + 1}`}
              style={{ width: i === cur ? 18 : 6, height: 6, padding: 0, border: 0, borderRadius: RADIUS.chip, background: i === cur ? "#fff" : "rgba(255,255,255,.3)", cursor: "pointer", transition: "width .25s ease" }} />
          ))}
        </div>
      )}

      </>}

      {/* Fermée = cachée (sportif et coach, 15/12) ; toujours montée : la fiche d'un test et le retrait d'un objectif passent par elle. */}
      <div style={{ display: progression && !open ? "none" : undefined }}>
      <DestinationSheet open={open} onOpenChange={setSheet} light scrollerRef={scroller} label={he ? "Ses objectifs" : "Tes objectifs"} more="tous les tests"
        collapsedH="calc(140px + env(safe-area-inset-bottom,0px))"
        title={he ? "Ses objectifs" : "Tes objectifs"} sub={progression ? (trophies.length ? `${trophies.length} test${trophies.length > 1 ? "s" : ""} daté${trophies.length > 1 ? "s" : ""}` : `Date un test pour le poser sur ${he ? "sa" : "ta"} courbe`) : `${cards.length} sur ${MAX_OBJECTIVES}`}>
        {/* Toujours monté : la fiche d'un test et le retrait d'un objectif passent par lui, feuille repliée aussi. */}
        <div style={{ display: open ? "block" : "none" }}>{tests}</div>
      </DestinationSheet>
      </div>
    </div>
  );
}
