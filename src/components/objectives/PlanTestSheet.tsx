"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import posthog from "@/lib/ph";
import { BottomSheet } from "@/components/tests/TestsPanel";
import { METRIC_DISPLAY, type MetricKey } from "@/lib/testNorms";
import { createClient } from "@/lib/supabase/client";
import { upsertTestResult } from "@/lib/testResults";
import { toast } from "@/lib/toast";
import { CLR, FS, FW, RADIUS, GRAD } from "@/lib/theme";

/* « Je le teste en séance » (25/11) : propose où placer le 1er test (POST /api/objectives/plan-test sans
   `apply`), le sportif choisit le jour, puis la ligne test est écrite. Ouvert depuis « Renseigne ton 1er
   test » sur la fiche d'un test sans valeur (une seule entrée, plus de carte « Teste-le cette semaine »).
   Jamais un test placé dans une séance inadaptée (la route ne le propose pas). */

type Opt = { kind: "mark" | "start" | "new"; date: string; sessionId: string | null; sessionName: string | null };
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const dayTxt = (iso: string) => new Date(`${iso}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const optTitle = (o: Opt) => o.kind === "new" ? `${dayTxt(o.date)} · une courte séance test` : o.kind === "mark" ? `${dayTxt(o.date)} · dans ta séance ${o.sessionName ?? ""}` : `${dayTxt(o.date)} · au début de ta séance ${o.sessionName ?? ""}`;
const optSub = (o: Opt) => o.kind === "new" ? "Échauffement puis le test, environ 30 minutes." : o.kind === "mark" ? "Elle contient déjà ce mouvement : cette ligne devient ton test." : "Juste après l'échauffement : un test se fait frais.";
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

const num = (s: string) => { const n = Number(s.replace(",", ".").trim()); return s.trim() && Number.isFinite(n) && n > 0 ? n : null; };

/* 30/11 (Gildas) : la même feuille demande aussi la cible (facultative, jamais préremplie : le record sert
   d'indication) et, si le test n'a encore aucune valeur, la valeur actuelle (facultative). */
export default function PlanTestSheet({ metric, onClose, hasValue = true, record = null, demo = false }: { metric: MetricKey; onClose: () => void; hasValue?: boolean; record?: string | null;
  /** Démo (sandbox) : AUCUN appel serveur, la route lirait et écrirait le compte connecté (30/11). */
  demo?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState<"loading" | "choose" | "saving" | "done" | "error">("loading");
  const [options, setOptions] = useState<Opt[]>([]);
  const [pick, setPick] = useState(0);
  const [test, setTest] = useState<string | undefined>();
  const [done, setDone] = useState("");
  /* « Une autre date » (30/11) : une séance test au jour choisi, au-delà de la semaine proposée (ex. dans 4 semaines). */
  const plus = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
  const [custom, setCustom] = useState(() => plus(todayLocal(), 28));
  const [target, setTarget] = useState("");
  const [current, setCurrent] = useState("");
  const unit = METRIC_DISPLAY[metric]?.unit ?? "";

  useEffect(() => {
    let alive = true;
    if (demo) { setTest(METRIC_DISPLAY[metric]?.name); setOptions([]); setPick(0); setState("choose"); return; }
    (async () => {
      const r = await fetch("/api/objectives/plan-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metric, today: todayLocal() }) }).catch(() => null);
      const j = r?.ok ? await r.json().catch(() => null) : null;
      if (!alive) return;
      if (!j?.options?.length) { setState("error"); return; }
      const opts = j.options as Opt[];
      setOptions(opts);
      setPick(Math.max(0, opts.findIndex(o => o.kind === j.recommended.kind && o.sessionId === j.recommended.sessionId && o.date === j.recommended.date)));
      setTest(j.test);
      setState("choose");
    })();
    return () => { alive = false; };
  }, [metric, demo]);

  async function apply() {
    if (demo) { toast("Démo : dans ton compte, la séance test est ajoutée à ton Programme."); onClose(); return; }
    const o: Opt | undefined = pick === options.length ? { kind: "new", date: custom, sessionId: null, sessionName: null } : options[pick];
    if (!o) return;
    setState("saving");
    const cur = !hasValue ? num(current) : null;
    if (cur !== null) {
      const { data: { user } } = await createClient().auth.getUser();
      const ok = user ? await upsertTestResult(user.id, { subjectUserId: user.id }, { name: METRIC_DISPLAY[metric]?.name ?? metric, unit: unit || "kg", value: cur, date: todayLocal() }) : false;
      if (!ok) { setState("error"); return; }
    }
    const r = await fetch("/api/objectives/plan-test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metric, today: todayLocal(), apply: o, target: num(target) }) }).catch(() => null);
    if (!r?.ok) { setState("error"); return; }
    setDone(`${cap(optTitle(o))}. Tu notes ta valeur en séance.`);
    setState("done");
    router.refresh();
    posthog.capture("objective_test_planned", { metric, kind: o.kind });
  }

  const cta: React.CSSProperties = { width: "100%", height: 52, marginTop: 18, borderRadius: RADIUS.block, border: 0, background: GRAD.cta, color: "#fff", fontFamily: "inherit", fontSize: FS.xl, fontWeight: FW.heavy, cursor: "pointer" };
  return (
    <BottomSheet title={state === "done" ? "Test planifié" : "Planifie ton test"} subtitle={test} onClose={onClose}>
      {state === "loading" && <div style={{ fontSize: FS.md, color: CLR.text2 }}>…</div>}
      {state === "error" && <div style={{ fontSize: FS.md, color: CLR.accent }}>Impossible de préparer le test. Réessaie, ou renseigne ta valeur directement.</div>}
      {state === "done" && (
        <>
          <div style={{ fontSize: FS.lg, lineHeight: 1.5 }}>{done}</div>
          <button type="button" onClick={() => router.push("/week")} style={cta}>Voir mon planning</button>
          <button type="button" onClick={onClose} style={{ display: "block", margin: "10px auto 0", border: 0, background: "none", color: CLR.text2, fontFamily: "inherit", fontSize: FS.md, fontWeight: FW.bold, cursor: "pointer" }}>Fermer</button>
        </>
      )}
      {(state === "choose" || state === "saving") && (
        <>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {options.map((o, i) => {
              const on = i === pick;
              return (
                <button key={`${o.kind}-${o.sessionId ?? o.date}`} type="button" onClick={() => setPick(i)} aria-pressed={on}
                  style={{ display: "grid", gridTemplateColumns: "22px 1fr", gap: 12, alignItems: "start", textAlign: "left", padding: "12px 14px", borderRadius: RADIUS.block, border: on ? `2px solid ${CLR.ink}` : "1px solid rgba(0,0,0,.1)", background: on ? CLR.surfaceAlt : "#fff", color: CLR.ink, fontFamily: "inherit", cursor: "pointer" }}>
                  <span style={{ width: 20, height: 20, marginTop: 1, borderRadius: "50%", border: on ? `6px solid ${CLR.ink}` : "2px solid rgba(0,0,0,.25)", boxSizing: "border-box" }} />
                  <span>
                    <span style={{ display: "block", fontSize: FS.lg, fontWeight: FW.heavy }}>{cap(optTitle(o))}</span>
                    <span style={{ display: "block", fontSize: FS.base, color: CLR.text2, marginTop: 2 }}>{optSub(o)}</span>
                  </span>
                </button>
              );
            })}
            {/* Une autre date : séance test dédiée ce jour-là. */}
            <div role="button" tabIndex={0} onClick={() => setPick(options.length)} aria-pressed={pick === options.length}
              style={{ display: "grid", gridTemplateColumns: "22px 1fr", gap: 12, alignItems: "center", textAlign: "left", padding: "12px 14px", borderRadius: RADIUS.block, border: pick === options.length ? `2px solid ${CLR.ink}` : "1px solid rgba(0,0,0,.1)", background: pick === options.length ? CLR.surfaceAlt : "#fff", color: CLR.ink, cursor: "pointer" }}>
              <span style={{ width: 20, height: 20, borderRadius: "50%", border: pick === options.length ? `6px solid ${CLR.ink}` : "2px solid rgba(0,0,0,.25)", boxSizing: "border-box" }} />
              <span style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                <span style={{ fontSize: FS.lg, fontWeight: FW.heavy }}>{options.length ? "Une autre date" : "Le jour du test"}</span>
                <input type="date" min={todayLocal()} value={custom} onClick={e => { e.stopPropagation(); setPick(options.length); }} onChange={e => { setCustom(e.target.value); setPick(options.length); }}
                  style={{ fontSize: FS.xl, border: "1px solid rgba(0,0,0,.12)", borderRadius: RADIUS.control, padding: "5px 9px", fontFamily: "inherit", color: CLR.ink, background: "#fff" }} />
              </span>
            </div>
          </div>
          {/* Valeur actuelle (jamais testé) et cible : facultatives. */}
          <div style={{ display: "grid", gridTemplateColumns: hasValue ? "1fr" : "1fr 1fr", gap: 8, marginTop: 14 }}>
            {!hasValue && (
              <label style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", borderRadius: RADIUS.block, background: CLR.surfaceAlt }}>
                <span style={{ fontSize: FS.base, fontWeight: FW.heavy }}>Ta valeur actuelle <span style={{ fontWeight: FW.semibold, color: CLR.muted }}>· si tu la connais</span></span>
                <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <input type="text" inputMode="decimal" value={current} onChange={e => setCurrent(e.target.value)} placeholder="Je ne sais pas encore"
                    style={{ flex: 1, minWidth: 0, fontSize: FS.xl, border: "1px solid rgba(0,0,0,.12)", borderRadius: RADIUS.control, padding: "7px 10px", fontFamily: "inherit", color: CLR.ink, background: "#fff" }} />
                  {unit && <span style={{ fontSize: FS.base, color: CLR.text2 }}>{unit}</span>}
                </span>
              </label>
            )}
            <label style={{ display: "flex", flexDirection: "column", gap: 6, padding: "10px 12px", borderRadius: RADIUS.block, background: CLR.surfaceAlt }}>
              <span style={{ fontSize: FS.base, fontWeight: FW.heavy }}>Ton objectif <span style={{ fontWeight: FW.semibold, color: CLR.muted }}>· facultatif</span></span>
              <span style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="text" inputMode="decimal" value={target} onChange={e => setTarget(e.target.value)} placeholder={record ? `Record : ${record}` : "Ex. ton prochain record"}
                  style={{ flex: 1, minWidth: 0, fontSize: FS.xl, border: "1px solid rgba(0,0,0,.12)", borderRadius: RADIUS.control, padding: "7px 10px", fontFamily: "inherit", color: CLR.ink, background: "#fff" }} />
                {unit && <span style={{ fontSize: FS.base, color: CLR.text2 }}>{unit}</span>}
              </span>
            </label>
          </div>
          <button type="button" onClick={apply} disabled={state === "saving"} style={{ ...cta, opacity: state === "saving" ? 0.7 : 1 }}>
            {state === "saving" ? "Préparation…" : "Planifier le test"}
          </button>
        </>
      )}
    </BottomSheet>
  );
}
