"use client";

import type { TestPlan } from "@/lib/objectivePlan";
import CoachPlanTestSheet, { OBJECTIVE_PLAN_DONE } from "@/components/objectives/CoachPlanTestSheet";

import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useEffect, useMemo, useState } from "react";
import posthog from "@/lib/ph";
import { toast } from "@/lib/toast";
import { addDays, catalogFor, defById, fmtValue, groupOf, GROUP_LABEL, GROUP_ICON, lowerIsBetter, metricOfName, MAX_OBJECTIVES, FORME, REGULARITY, RECOVERY, type ObjectiveDef } from "@/lib/objectives";
import { METRIC_DISPLAY, type MetricKey } from "@/lib/testNorms";
import { METRIC_QUALITY, QUALITY_META, QUALITY_ORDER } from "@/lib/testQualities";
import { objectivePhoto } from "@/components/objectives/ObjectivesHub";
import SheetModal from "@/components/ui/SheetModal";
import { Skel } from "@/components/ui/Skeleton";
import type { CoachAthlete } from "@/types";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";

/* Onglet Objectifs du coach, vue Groupe (P4, 29/11/2026, POC JXgk v65, validé par Gildas).
   Deux actions, rien d'autre : voir les objectifs assignés, en assigner un.
   - Une carte par objectif suivi, avec le classement de ceux qui le suivent. Tap sur un sportif = sa fiche
     de ce test (`onSelectAthlete(id, metric)`).
   - « ＋ Fixer un objectif » en haut (ou « ＋ Sportif » dans une carte) : la bibliothèque, puis Assigner. Assigner
     montre le dernier résultat de chacun sur ce test : c'est là que vivent les tests hors objectif.
   Pas de feuille fixe, deux niveaux au plus, un retour partout. */

type Val = { first: number; last: number; lastDate: string; n: number };
export type Group = { tests: { key: string; name: string; unit: string; qualities?: string[] | null }[]; values: Record<string, Record<string, Val>>; objectives: Record<string, { id: string; start: string; deadline: string }[]>;
  /** Prochaine séance test de chaque objectif, par sportif (30/11 : la date vient du Programme). */
  plans?: Record<string, Record<string, TestPlan>> };

const FR_M = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const dayLabel = (s: string) => { const d = new Date(`${s}T12:00:00`); return `${d.getDate() === 1 ? "1er" : d.getDate()} ${FR_M[d.getMonth()]}`; };
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const ini = (n: string) => n.split(/\s+/).map(p => p[0]).join("").slice(0, 2).toUpperCase();
const first = (n: string) => n.split(" ")[0];
const fold = (t: string) => t.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const INK = CLR.ink, MUTED = CLR.muted, ACCENT = CLR.accentLight;
const CTA = GRAD.cta;

/* Tous les tests qu'un sportif peut suivre (comme sa liste « Tous »), plus régularité, récupération, jour J. */
const ALL_DEFS: ObjectiveDef[] = [
  ...(Object.keys(METRIC_DISPLAY) as MetricKey[]).filter(m => m !== "dropJumpContact" && METRIC_QUALITY[m]?.length).map(m => defById(`metric:${m}`)).filter((d): d is ObjectiveDef => !!d),
  REGULARITY, RECOVERY, FORME,
];

function Avatar({ name, size = 34, light = false }: { name: string; size?: number; light?: boolean }) {
  return (
    <span aria-hidden style={{ width: size, height: size, borderRadius: "50%", display: "grid", placeItems: "center", flexShrink: 0, fontSize: size * 0.34, fontWeight: FW.heavy, letterSpacing: LS.wide, background: light ? CLR.line : "rgba(255,255,255,.1)", color: light ? INK : "#fff", boxShadow: light ? "none" : "inset 0 0 0 1px rgba(255,255,255,.08)" }}>{ini(name)}</span>
  );
}
function Stack({ names }: { names: string[] }) {
  return (
    <span style={{ display: "inline-flex" }} aria-label={names.join(", ")}>
      {names.slice(0, 4).map((n, i) => (
        <i key={n + i} style={{ fontStyle: "normal", width: 24, height: 24, borderRadius: "50%", display: "grid", placeItems: "center", fontSize: FS["2xs"], fontWeight: FW.heavy, marginLeft: i ? -7 : 0, background: "#fff", color: INK, border: `2px solid ${alpha(CLR.night, 0.9)}` }}>{ini(n)}</i>
      ))}
    </span>
  );
}

export default function CoachGroupObjectives({ athletes, onSelectAthlete, demo }: {
  athletes: CoachAthlete[];
  /** Tap sur un sportif : sa vue, ouverte sur la fiche du test (metric) s'il est reconnu. */
  onSelectAthlete: (id: string, metric?: string | null) => void;
  /** Démo (sandbox) : données factices, rien n'est lu ni écrit. */
  demo?: Group;
}) {
  const [g, setG] = useState<Group | null>(null);
  const [failed, setFailed] = useState(false);
  const [rev, setRev] = useState(0);
  /* Planifier le test d'un objectif du groupe (30/11) : une séance test dans le Programme de chaque sportif coché. */
  const [planFor, setPlanFor] = useState<{ metric: MetricKey; ids: string[]; pre: string[] } | null>(null);
  useEffect(() => {
    const on = () => setRev(v => v + 1);
    window.addEventListener(OBJECTIVE_PLAN_DONE, on);
    return () => window.removeEventListener(OBJECTIVE_PLAN_DONE, on);
  }, []);
  const [lib, setLib] = useState(false);
  const [assign, setAssign] = useState<{ def: ObjectiveDef; fromLib: boolean } | null>(null);
  const today = todayLocal();

  useEffect(() => {
    if (demo) { setG(demo); return; }
    let alive = true;
    fetch("/api/coach/group-objectives")
      .then(r => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((j: Group) => { if (alive) { setG(j); setFailed(false); } })
      .catch(e => { console.error("[objectifs du groupe] lecture", e); if (alive) setFailed(true); });
    return () => { alive = false; };
  }, [rev, demo]);

  const sports = useMemo(() => Array.from(new Set(athletes.map(a => a.sport ?? null))), [athletes]);
  const sport = sports[0] ?? null;
  const defOf = (id: string) => sports.map(s => defById(id, s)).find(Boolean) ?? null;
  // Valeurs d'un sportif pour une mesure : le test du groupe reconnu comme cette mesure.
  const keyOf = useMemo(() => {
    const m = new Map<string, { key: string; unit: string }>();
    for (const t of g?.tests ?? []) { const k = metricOfName(t.key); if (k && !m.has(k)) m.set(k, { key: t.key, unit: t.unit }); }
    return m;
  }, [g]);
  const valueOf = (aid: string, def: ObjectiveDef) => {
    if (def.measure.kind !== "metric") return null;
    const t = keyOf.get(def.measure.metric);
    const v = t ? g?.values[aid]?.[t.key] : null;
    return v && t ? { ...v, unit: METRIC_DISPLAY[def.measure.metric]?.unit ?? t.unit } : null;
  };

  // Objectifs suivis : un par objectif, ses sportifs et leurs dates ; le plus partagé d'abord.
  const groupObjs = useMemo(() => {
    if (!g) return [];
    const by = new Map<string, { def: ObjectiveDef; who: { a: CoachAthlete; plan: TestPlan | null }[] }>();
    for (const a of athletes) for (const o of g.objectives[a.id] ?? []) {
      const def = defById(o.id, a.sport);
      if (!def) continue;
      const cur = by.get(o.id) ?? { def, who: [] };
      cur.who.push({ a, plan: g.plans?.[a.id]?.[o.id] ?? null });
      by.set(o.id, cur);
    }
    return Array.from(by.values()).map(x => ({ ...x, next: x.who.map(w => w.plan?.next).filter((d): d is string => !!d && d >= today).sort()[0] ?? null }))
      .sort((x, y) => y.who.length - x.who.length || (x.next ?? "9").localeCompare(y.next ?? "9"));
  }, [g, athletes, today]);

  const openAssign = (def: ObjectiveDef, fromLib: boolean) => { setLib(false); setAssign({ def, fromLib }); };
  const closeAssign = () => { const back = assign?.fromLib; setAssign(null); if (back) setLib(true); };

  let body: React.ReactNode;
  if (failed) body = (
    <div role="alert" style={{ borderRadius: RADIUS.card, padding: 20, background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.1)", color: "rgba(255,255,255,.8)", fontSize: FS.md }}>
      Les objectifs du groupe n&apos;ont pas pu être chargés.{" "}
      <button type="button" onClick={() => setRev(v => v + 1)} style={{ border: 0, background: "none", color: ACCENT, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit", fontSize: FS.md, padding: 0 }}>Réessayer</button>
    </div>
  );
  else if (!g) body = <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>{[0, 1].map(i => <Skel key={i} dark h={220} r={24} />)}</div>;
  else if (groupObjs.length === 0) body = (
    <div style={{ borderRadius: 26, padding: "30px 22px 22px", textAlign: "center", background: "linear-gradient(180deg,rgba(255,255,255,.07),rgba(255,255,255,.03))", border: "1px solid rgba(255,255,255,.1)" }}>
      <div aria-hidden style={{ fontSize: FS["7xl"] }}>🏁</div>
      <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, marginTop: 8, letterSpacing: LS.snug }}>Fixe un 1er objectif au groupe</div>
      <div style={{ fontSize: FS.md, color: "rgba(255,255,255,.6)", margin: "8px auto 20px", lineHeight: 1.5, maxWidth: 300 }}>Un test, un ou plusieurs sportifs. Leur classement s&apos;affiche ici, et le test se planifie dans leur Programme.</div>
      <button type="button" onClick={() => setLib(true)} className="tpc-press"
        style={{ width: "100%", height: 52, border: 0, borderRadius: RADIUS.block, background: CTA, color: "#fff", fontSize: FS.lg, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit", boxShadow: SHADOW.cta }}>
        Fixer un objectif
      </button>
    </div>
  );
  else body = (
    <>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {groupObjs.map(o => {
          const metric = o.def.measure.kind === "metric" ? o.def.measure.metric : null;
          const lower = metric ? lowerIsBetter(metric) : false;
          const rows = o.who.map(w => ({ ...w, v: valueOf(w.a.id, o.def) }));
          const has = rows.filter(r => r.v).sort((x, y) => lower ? x.v!.last - y.v!.last : y.v!.last - x.v!.last);
          const none = rows.filter(r => !r.v);
          const days = o.next ? Math.ceil((Date.parse(o.next) - Date.parse(today)) / 86400000) : null;
          return (
            <section key={o.def.id} aria-label={o.def.label} style={{ borderRadius: RADIUS.card, overflow: "hidden", background: "rgba(255,255,255,.045)", border: "1px solid rgba(255,255,255,.09)", boxShadow: "0 16px 36px rgba(0,0,0,.28)" }}>
              <div style={{ position: "relative", height: 112, display: "flex", alignItems: "flex-end", gap: 12, padding: "14px 16px" }}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={objectivePhoto(o.def, sport)} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(1) contrast(1.15) brightness(.42)" }} />
                <span aria-hidden style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg,${alpha(CLR.night, 0)} 30%,${alpha(CLR.night, 0.75)})` }} />
                {days !== null && days >= 0 && (
                  <span style={{ position: "absolute", top: 12, left: 14, fontSize: FS.xs, fontWeight: FW.heavy, letterSpacing: LS.wide, padding: "3px 8px", borderRadius: RADIUS.pill, background: "rgba(0,0,0,.5)", color: "#fff", backdropFilter: "blur(6px)" }}>{days === 0 ? "Test aujourd'hui" : `Prochain test J-${days}`}</span>
                )}
                <span style={{ position: "relative", flex: 1, minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: FS["3xl"], fontWeight: FW.black, letterSpacing: LS.tight, lineHeight: 1.15 }}>{o.def.label}</b>
                  <small style={{ fontSize: FS.base, color: "rgba(255,255,255,.7)" }}>{o.who.length} sportif{o.who.length > 1 ? "s" : ""}</small>
                </span>
                {metric && (
                  <button type="button" onClick={() => setPlanFor({ metric, ids: o.who.map(w => w.a.id), pre: o.who.filter(w => !w.plan?.next).map(w => w.a.id) })} aria-label={`Planifier le test ${o.def.label}`}
                    style={{ position: "relative", border: 0, borderRadius: RADIUS.pill, background: CTA, color: "#fff", fontSize: FS.base, fontWeight: FW.heavy, padding: "8px 13px", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
                    📅 Planifier
                  </button>
                )}
                <button type="button" onClick={() => openAssign(o.def, false)} aria-label={`Ajouter un sportif à ${o.def.label}`}
                  style={{ position: "relative", border: 0, borderRadius: RADIUS.pill, background: "rgba(255,255,255,.94)", color: INK, fontSize: FS.base, fontWeight: FW.heavy, padding: "8px 13px", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>
                  ＋ Sportif
                </button>
              </div>
              <div>
                {[...has, ...none].map((r, i) => {
                  const v = r.v, d = v && v.n > 1 ? v.last - v.first : 0;
                  const up = d !== 0 && (d < 0) === lower;
                  const unit = v?.unit ?? "";
                  return (
                    <button key={r.a.id} type="button" className="tpc-press" onClick={() => onSelectAthlete(r.a.id, metric)}
                      style={{ display: "grid", gridTemplateColumns: "18px 34px 1fr auto 10px", alignItems: "center", columnGap: 12, width: "100%", padding: "13px 16px", border: 0, borderTop: "1px solid rgba(255,255,255,.07)", background: "none", color: "#fff", cursor: "pointer", textAlign: "left", fontFamily: "inherit" }}>
                      <span style={{ fontSize: FS.base, fontWeight: FW.heavy, color: "rgba(255,255,255,.45)", fontVariantNumeric: "tabular-nums" }}>{v ? i + 1 : "·"}</span>
                      <Avatar name={r.a.name} />
                      <span style={{ minWidth: 0 }}>
                        <b style={{ display: "block", fontSize: FS.lg, fontWeight: FW.heavy }}>{first(r.a.name)}</b>
                        <small style={{ display: "block", fontSize: FS.base, color: "rgba(255,255,255,.58)", marginTop: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                          {v && v.n > 1 && <span style={{ color: d === 0 ? "rgba(255,255,255,.7)" : up ? CLR.successLight : "#ff8a7a", fontWeight: FW.heavy }}>{d === 0 ? "= " : up ? "▲ " : "▼ "}{d !== 0 ? fmtValue(Math.abs(d), unit) : "stable"}</span>}
                          {v && v.n > 1 ? " · " : ""}{r.plan?.next ? `${v ? "test" : "1er test"} le ${dayLabel(r.plan.next)}` : r.plan?.pending ? "résultat à noter" : "pas de test prévu"}
                        </small>
                      </span>
                      <span style={{ fontSize: v ? FS["2xl"] : FS.base, fontWeight: v ? FW.black : FW.bold, color: v ? "#fff" : "rgba(255,255,255,.5)", fontVariantNumeric: "tabular-nums", letterSpacing: v ? "-.01em" : 0 }}>{v ? fmtValue(v.last, unit) : "à tester"}</span>
                      <span aria-hidden style={{ color: "rgba(255,255,255,.35)", fontWeight: FW.heavy }}>›</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    </>
  );

  return (
    <div style={{ color: "#fff", paddingBottom: "calc(110px + env(safe-area-inset-bottom, 0px))" }}>
      {/* L'action en haut, à côté du titre (29/11, Gildas) ; sans objectif, la carte vide la porte. */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, margin: "6px 0 16px" }}>
        <span style={{ minWidth: 0 }}>
          <b style={{ display: "block", fontSize: FS["3xl"], fontWeight: FW.black, letterSpacing: LS.tight }}>Objectifs du groupe</b>
          {groupObjs.length > 0 && <small style={{ fontSize: FS.base, color: "rgba(255,255,255,.55)" }}>{groupObjs.length} suivi{groupObjs.length > 1 ? "s" : ""}</small>}
        </span>
        {groupObjs.length > 0 && (
          <button type="button" onClick={() => setLib(true)} className="tpc-press"
            style={{ flexShrink: 0, display: "flex", alignItems: "center", gap: 6, height: 42, padding: "0 16px", border: 0, borderRadius: RADIUS.pill, background: CTA, color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit", boxShadow: SHADOW.cta, whiteSpace: "nowrap" }}>
            <span aria-hidden style={{ fontSize: FS["2xl"], fontWeight: FW.semibold, lineHeight: 1 }}>＋</span> Fixer un objectif
          </button>
        )}
      </div>
      {body}

      {lib && g && <Library sports={sports} followed={groupObjs.map(o => ({ id: o.def.id, names: o.who.map(w => w.a.name) }))} onClose={() => setLib(false)} onPick={d => openAssign(d, true)} />}
      {assign && g && (
        <AssignObjective def={assign.def} athletes={athletes} current={g.objectives} sport={sport} valueOf={valueOf}
          onClose={closeAssign} defOf={defOf} demo={!!demo}
          onDone={ids => {
            const d = assign.def;
            setAssign(null); setRev(v => v + 1);
            /* Assigner = planifier le test ensuite (comme côté sportif), refermable. */
            if (d.measure.kind === "metric" && ids.length) setPlanFor({ metric: d.measure.metric, ids, pre: ids });
          }} />
      )}
      {planFor && (
        <CoachPlanTestSheet metric={planFor.metric} demo={!!demo}
          athletes={planFor.ids.map(id => ({ id, name: athletes.find(a => a.id === id)?.name ?? "" }))}
          preselected={planFor.pre.length ? planFor.pre : planFor.ids} onClose={() => setPlanFor(null)} />
      )}
    </div>
  );
}

/* La bibliothèque des objectifs : recherche, « Pour ton groupe » (la batterie du sport de chacun), « Tous »,
   les qualités. Les objectifs déjà suivis sont cerclés avec leurs sportifs. */
function Library({ sports, followed, onClose, onPick }: {
  sports: (string | null)[]; followed: { id: string; names: string[] }[]; onClose: () => void; onPick: (d: ObjectiveDef) => void;
}) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("group");
  const forGroup = useMemo(() => {
    const all = sports.flatMap(s => catalogFor(s));
    return all.filter((d, i) => all.findIndex(x => x.id === d.id) === i);
  }, [sports]);
  const groups = useMemo(() => {
    const q = fold(query.trim());
    const base = q || filter !== "group" ? [...forGroup, ...ALL_DEFS].filter((d, i, a) => a.findIndex(x => x.id === d.id) === i) : forGroup;
    const list = q
      ? base.filter(d => fold(`${d.label} ${d.measure.kind === "metric" ? METRIC_DISPLAY[d.measure.metric]?.name ?? "" : ""}`).includes(q))
      : filter === "group" || filter === "all" ? base
      : base.filter(d => d.measure.kind === "metric" && (METRIC_QUALITY[d.measure.metric] ?? []).includes(filter as never));
    const m = new Map<string, ObjectiveDef[]>();
    for (const d of list) { const k = groupOf(d); m.set(k, [...(m.get(k) ?? []), d]); }
    return Array.from(m.entries());
  }, [forGroup, query, filter]);
  const sport = sports[0] ?? null;

  return (
    <SheetModal label="Fixer un objectif" onClose={onClose}>
      <div style={{ paddingRight: 40 }}>
        <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.bold, color: INK, letterSpacing: LS.tight }}>Fixer un objectif</div>
        <div style={{ fontSize: FS.md, color: MUTED, marginTop: 3 }}>Choisis le test, puis les sportifs et leurs dates.</div>
      </div>
      <label style={{ display: "flex", alignItems: "center", gap: 8, background: "#fff", border: "1px solid rgba(0,0,0,.07)", borderRadius: RADIUS.block, padding: "0 14px", margin: "16px 0 12px" }}>
        <span aria-hidden style={{ color: MUTED }}>🔍</span>
        <input type="text" enterKeyHint="search" value={query} onChange={e => setQuery(e.target.value)} placeholder="Rechercher un test : squat, sprint, CMJ…" aria-label="Rechercher un test"
          style={{ flex: 1, minWidth: 0, background: "transparent", border: 0, outline: "none", color: INK, fontSize: FS.xl, fontFamily: "inherit", padding: "13px 0" }} />
        {query && <button type="button" onClick={() => setQuery("")} aria-label="Effacer la recherche" style={{ border: 0, background: "none", color: MUTED, fontSize: FS.xl, cursor: "pointer" }}>✕</button>}
      </label>
      {!query.trim() && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", margin: "0 -18px", padding: "0 18px 2px", scrollbarWidth: "none" }}>
          {([["group", "Pour ton groupe"], ["all", "Tous"], ...QUALITY_ORDER.filter(q => q !== "polyvalence").map(q => [q, `${QUALITY_META[q].emoji} ${QUALITY_META[q].label.split(" / ")[0]}`])] as [string, string][]).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={filter === k} onClick={() => setFilter(k)}
              style={{ flexShrink: 0, border: `1px solid ${filter === k ? INK : "rgba(0,0,0,.09)"}`, background: filter === k ? INK : "#fff", color: filter === k ? "#fff" : INK, borderRadius: RADIUS.pill, padding: "8px 14px", fontSize: FS.base, fontWeight: FW.bold, cursor: "pointer", fontFamily: "inherit" }}>{l}</button>
          ))}
        </div>
      )}
      {groups.length === 0 && <div style={{ fontSize: FS.md, color: MUTED, padding: "24px 0" }}>Aucun test ne correspond.</div>}
      {groups.map(([grp, defs]) => (
        <div key={grp}>
          <div style={{ fontSize: FS.lg, fontWeight: FW.black, color: INK, margin: "20px 0 10px" }}>{GROUP_ICON[grp as keyof typeof GROUP_ICON]} {GROUP_LABEL[grp as keyof typeof GROUP_LABEL]}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 10 }}>
            {defs.map(d => {
              const f = followed.find(x => x.id === d.id);
              return (
                <button key={d.id} type="button" className="tpc-press" onClick={() => onPick(d)} aria-label={f ? `${d.label}, suivi par ${f.names.join(", ")}` : d.label}
                  style={{ position: "relative", height: 124, borderRadius: RADIUS.card, overflow: "hidden", padding: 0, border: f ? `2px solid ${CLR.accent}` : "1px solid rgba(0,0,0,.06)", background: CLR.night, color: "#fff", textAlign: "left", cursor: "pointer", fontFamily: "inherit", boxShadow: "0 6px 16px rgba(0,0,0,.12)" }}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={objectivePhoto(d, sport)} alt="" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(1) contrast(1.15) brightness(.45)" }} />
                  <span aria-hidden style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg,transparent 30%,${alpha(CLR.night, 0.9)})` }} />
                  {f && <span style={{ position: "absolute", top: 8, left: 8 }}><Stack names={f.names} /></span>}
                  <span style={{ position: "absolute", left: 11, right: 11, bottom: 10, fontSize: FS.md, fontWeight: FW.heavy, lineHeight: 1.2 }}>{d.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </SheetModal>
  );
}

/* Assigner un objectif à un ou plusieurs sportifs (le parallèle de ProgramAssignModal). Chaque ligne montre
   le dernier résultat du sportif sur ce test ; cochée, elle porte sa date de test. Ceux qui le suivent déjà
   sont cochés avec leur date ; un sportif à 3 objectifs ne peut pas en recevoir un 4e. */
function AssignObjective({ def, athletes, current, sport, valueOf, onClose, onDone, defOf, demo = false }: {
  def: ObjectiveDef; athletes: CoachAthlete[]; current: Group["objectives"]; sport: string | null; demo?: boolean;
  valueOf: (aid: string, def: ObjectiveDef) => (Val & { unit: string }) | null;
  onClose: () => void;
  /** Reçoit les sportifs à qui l'objectif a été assigné. */
  onDone: (ids: string[]) => void; defOf: (id: string) => ObjectiveDef | null;
}) {
  const today = todayLocal();
  const fallback = addDays(today, (def.defaultWeeks || 8) * 7);
  const existing = (aid: string) => (current[aid] ?? []).find(o => o.id === def.id) ?? null;
  const full = (aid: string) => !existing(aid) && (current[aid] ?? []).length >= MAX_OBJECTIVES;
  const [sel, setSel] = useState<string[]>(() => athletes.filter(a => existing(a.id)).map(a => a.id));
  const [busy, setBusy] = useState(false);
  const toggle = (id: string) => setSel(s => s.includes(id) ? s.filter(x => x !== id) : [...s, id]);
  /* Échange sur place (30/11, P5) : un sportif qui suit déjà 3 objectifs se coche aussi ; le coach choisit
     lequel le nouveau remplace. Pas de choix = pas d'assignation possible pour lui. */
  const [replace, setReplace] = useState<Record<string, string>>({});
  const missingSwap = sel.filter(id => full(id) && !replace[id]);
  const ready = sel.length > 0 && missingSwap.length === 0;
  const { isMd } = useBreakpoint();
  const isMetric = def.measure.kind === "metric";

  async function submit() {
    if (!ready || busy) return;
    if (demo) { toast("Démo : rien n'est enregistré. Crée ton compte pour assigner tes objectifs."); onDone([]); return; }
    setBusy(true);
    /* Plus de date choisie (30/11) : la date vient de la séance test ; la colonne garde une échéance technique. */
    const body = { objectiveId: def.id, athletes: sel.map(id => ({ athleteId: id, deadline: existing(id)?.deadline ?? fallback, ...(full(id) && replace[id] ? { replace: replace[id] } : {}) })) };
    const r = await fetch("/api/coach/group-objectives", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    const j = r ? await r.json().catch(() => null) : null;
    setBusy(false);
    if (!r || !j?.results) { toast("L'objectif n'a pas pu être assigné. Réessaie."); return; }
    const res = j.results as Record<string, string>;
    const who = (k: string) => sel.filter(id => res[id] === k).map(id => first(athletes.find(a => a.id === id)?.name ?? ""));
    const ok = [...who("added"), ...who("updated"), ...who("replaced")];
    const fullN = who("full"), err = who("error");
    posthog.capture("coach_objective_assigned", { objective: def.id, athletes: sel.length, added: who("added").length, replaced: who("replaced").length, full: fullN.length, errors: err.length });
    toast([ok.length ? `${def.label} : ${ok.join(", ")}` : null, fullN.length ? `${fullN.join(", ")} a déjà 3 objectifs` : null, err.length ? `échec pour ${err.join(", ")}` : null].filter(Boolean).join(" · "), { tone: err.length ? "default" : "success" });
    onDone(sel.filter(id => res[id] === "added" || res[id] === "updated" || res[id] === "replaced"));
  }

  return (
    <SheetModal label={`Assigner ${def.label}`} onClose={onClose}
      footer={
        <button type="button" disabled={!ready || busy} onClick={submit}
          style={{ width: "100%", height: 52, border: 0, borderRadius: RADIUS.block, background: ready ? CTA : CLR.lineStrong, color: "#fff", fontSize: FS.lg, fontWeight: FW.heavy, cursor: ready ? "pointer" : "default", fontFamily: "inherit", opacity: busy ? .7 : 1, boxShadow: ready ? SHADOW.cta : "none" }}>
          {busy ? "…" : !sel.length ? "Choisis au moins un sportif" : missingSwap.length ? `Choisis l'objectif à remplacer pour ${first(athletes.find(a => a.id === missingSwap[0])?.name ?? "")}` : `Assigner à ${sel.length} sportif${sel.length > 1 ? "s" : ""}`}
        </button>
      }>
      <div style={{ position: "relative", height: 128, borderRadius: RADIUS.card, overflow: "hidden", marginRight: 40 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={objectivePhoto(def, sport)} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(1) contrast(1.1) brightness(.45)" }} />
        <span style={{ position: "absolute", left: 16, right: 16, bottom: 14, color: "#fff" }}>
          <small style={{ display: "block", fontSize: FS.sm, fontWeight: FW.bold, color: "rgba(255,255,255,.7)" }}>Assigner l&apos;objectif</small>
          <b style={{ display: "block", fontSize: FS["4xl"], fontWeight: FW.black, letterSpacing: LS.tight }}>{def.label}</b>
        </span>
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", margin: "20px 0 10px" }}>
        <b style={{ fontSize: FS.lg, fontWeight: FW.black, color: INK }}>Sportifs</b>
      </div>
      {/* Deux colonnes dès que la feuille est assez large (30/11, Gildas) ; une seule sur téléphone. */}
      <div style={{ display: "grid", gridTemplateColumns: isMd ? "1fr 1fr" : "1fr", gap: 8, alignItems: "start" }}>
        {athletes.map(a => {
          const on = sel.includes(a.id), had = existing(a.id), isFull = full(a.id), v = valueOf(a.id, def);
          const others = (current[a.id] ?? []).filter(o => o.id !== def.id).map(o => defOf(o.id)?.label).filter(Boolean);
          const sub = isFull ? (on ? "suit déjà 3 objectifs : lequel remplacer ?" : "suit déjà 3 objectifs · coche pour en remplacer un")
            : isMetric ? [had ? "le suit déjà" : null, v ? `dernier test ${fmtValue(v.last, v.unit)}` : "jamais testé"].filter(Boolean).join(" · ")
            : had ? "le suit déjà" : others.length ? `suit ${others.join(", ")}` : "aucun objectif";
          return (
            <div key={a.id} style={{ borderRadius: RADIUS.block, background: "#fff", border: `1.5px solid ${on ? CLR.accent : "rgba(0,0,0,.06)"}`, overflow: "hidden", transition: "border-color .15s ease" }}>
              <button type="button" onClick={() => { toggle(a.id); if (on) setReplace(r => { const n = { ...r }; delete n[a.id]; return n; }); }} aria-pressed={on}
                style={{ display: "flex", alignItems: "center", gap: 12, width: "100%", padding: "11px 14px", border: 0, background: "none", cursor: "pointer", textAlign: "left", fontFamily: "inherit", color: INK }}>
                <span aria-hidden style={{ width: 22, height: 22, borderRadius: RADIUS.chip, display: "grid", placeItems: "center", flexShrink: 0, fontSize: FS.base, fontWeight: FW.black, color: "#fff", background: on ? CLR.accent : "transparent", border: `1.5px solid ${on ? CLR.accent : "rgba(0,0,0,.22)"}` }}>{on ? "✓" : ""}</span>
                <Avatar name={a.name} light />
                <span style={{ flex: 1, minWidth: 0 }}>
                  <b style={{ display: "block", fontSize: FS.lg }}>{a.name}</b>
                  <small style={{ fontSize: FS.base, color: isFull && on && !replace[a.id] ? CLR.accent : MUTED }}>{sub}</small>
                </span>
              </button>
              {isFull && on && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "0 14px 12px 48px" }}>
                  {(current[a.id] ?? []).map(o => {
                    const picked = replace[a.id] === o.id;
                    return (
                      <button key={o.id} type="button" aria-pressed={picked} onClick={() => setReplace(r => ({ ...r, [a.id]: o.id }))}
                        style={{ border: `1.5px solid ${picked ? CLR.accent : "rgba(0,0,0,.12)"}`, background: picked ? alpha(CLR.accent, 0.08) : CLR.surfaceAlt, color: picked ? CLR.accent : INK, borderRadius: RADIUS.pill, padding: "6px 11px", fontSize: FS.base, fontWeight: FW.heavy, cursor: "pointer", fontFamily: "inherit" }}>
                        {picked ? "↺ " : ""}{defOf(o.id)?.label ?? o.id}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </SheetModal>
  );
}
