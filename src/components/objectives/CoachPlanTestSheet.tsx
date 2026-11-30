"use client";

import { useState } from "react";
import posthog from "@/lib/ph";
import { BottomSheet } from "@/components/tests/TestsPanel";
import { METRIC_DISPLAY, type MetricKey } from "@/lib/testNorms";
import { toast } from "@/lib/toast";

/* Planifier le test, côté coach (30/11/2026) : une vraie séance test dans le Programme de chaque sportif coché
   (POST /api/coach/session, même séance que « une courte séance test » côté sportif). C'est elle qui donne la
   date de l'objectif ; le résultat noté dedans remonte dans la fiche. */

export const OBJECTIVE_PLAN_DONE = "tpc:objective-plan-done";
const todayLocal = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const plus = (iso: string, n: number) => { const d = new Date(`${iso}T12:00:00`); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };

export function testSessionData(metric: MetricKey, date: string, target: number | null = null) {
  const name = METRIC_DISPLAY[metric]?.name ?? metric, unit = METRIC_DISPLAY[metric]?.unit || "kg";
  const tg = target !== null && target > 0 ? String(Math.round(target * 100) / 100).replace(".", ",") : null;
  return {
    date, name: `Séance test · ${name}`, notes: `Échauffement progressif 10 min\n${name} : test${tg ? ` · objectif ${tg}${unit ? ` ${unit}` : ""}` : ""}`, duration: 30, target_difficulty: 6,
    exercise_media: { "1": { comments: [], result: { value: "", unit, testName: name, ...(tg ? { target: tg } : {}) } } },
  };
}
const num = (s: string) => { const n = Number(s.replace(",", ".").trim()); return s.trim() && Number.isFinite(n) && n > 0 ? n : null; };

export default function CoachPlanTestSheet({ metric, athletes, preselected, demo = false, onClose }: {
  metric: MetricKey; athletes: { id: string; name: string }[]; preselected: string[]; demo?: boolean; onClose: () => void;
}) {
  const today = todayLocal();
  const [date, setDate] = useState(plus(today, 7));
  const [sel, setSel] = useState<string[]>(preselected);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  /* Cible de chaque sportif (30/11, Gildas) : facultative, saisie par le coach, jamais préremplie. */
  const [targets, setTargets] = useState<Record<string, string>>({});
  const unit = METRIC_DISPLAY[metric]?.unit ?? "";
  const name = METRIC_DISPLAY[metric]?.name ?? metric;

  async function apply() {
    if (!sel.length) return;
    if (demo) { toast("Démo : dans ton compte, la séance test est ajoutée au Programme de chaque sportif."); onClose(); return; }
    setBusy(true); setErr(null);
    const rs = await Promise.all(sel.map(id => fetch("/api/coach/session", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add", athleteId: id, data: testSessionData(metric, date, num(targets[id] ?? "")) }) }).then(r => r.ok).catch(() => false)));
    setBusy(false);
    const ok = rs.filter(Boolean).length;
    if (!ok) { setErr("La séance test n'a pas pu être ajoutée. Réessaie."); return; }
    posthog.capture("objective_test_planned", { metric, coach: true, count: ok });
    window.dispatchEvent(new Event(OBJECTIVE_PLAN_DONE));
    toast(ok < sel.length ? `Séance test ajoutée pour ${ok} sportif${ok > 1 ? "s" : ""} sur ${sel.length}.` : `Séance test ajoutée au Programme${sel.length > 1 ? ` de ${sel.length} sportifs` : ""}.`);
    onClose();
  }

  return (
    <BottomSheet title="Planifier le test" subtitle={name} onClose={onClose}>
      <label style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "12px 14px", borderRadius: 14, background: "#f7f6f4" }}>
        <span style={{ fontSize: 14.5, fontWeight: 800 }}>Le jour du test</span>
        <input type="date" min={today} value={date} onChange={e => setDate(e.target.value)}
          style={{ fontSize: 16, border: "1px solid rgba(0,0,0,.12)", borderRadius: 10, padding: "6px 10px", fontFamily: "inherit", color: "#171b1f", background: "#fff" }} />
      </label>
      <div style={{ fontSize: 13, fontWeight: 800, margin: "16px 0 8px" }}>{athletes.length > 1 ? "Sportifs et objectif de chacun" : "Son objectif"} <span style={{ fontWeight: 600, color: "#8a8f94" }}>· facultatif</span></div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
        {athletes.map(a => {
          const on = sel.includes(a.id);
          return (
            <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 12px", borderRadius: 14, border: `1.5px solid ${on ? "#d44000" : "rgba(0,0,0,.08)"}`, background: "#fff" }}>
              {athletes.length > 1 && (
                <button type="button" aria-pressed={on} aria-label={`${on ? "Retirer" : "Ajouter"} ${a.name}`} onClick={() => setSel(s => on ? s.filter(x => x !== a.id) : [...s, a.id])}
                  style={{ width: 22, height: 22, borderRadius: 7, display: "grid", placeItems: "center", flexShrink: 0, fontSize: 13, fontWeight: 900, color: "#fff", background: on ? "#d44000" : "transparent", border: `1.5px solid ${on ? "#d44000" : "rgba(0,0,0,.22)"}`, cursor: "pointer", padding: 0 }}>{on ? "✓" : ""}</button>
              )}
              <span style={{ flex: 1, minWidth: 0, fontSize: 14.5, fontWeight: 800, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{a.name || "Ce sportif"}</span>
              <label style={{ display: "flex", alignItems: "center", gap: 6, opacity: on ? 1 : .4 }}>
                <input type="text" inputMode="decimal" disabled={!on} placeholder="Objectif" value={targets[a.id] ?? ""} onChange={e => setTargets(t => ({ ...t, [a.id]: e.target.value }))}
                  aria-label={`Objectif de ${a.name}`} style={{ width: 84, fontSize: 16, border: "1px solid rgba(0,0,0,.12)", borderRadius: 10, padding: "6px 9px", fontFamily: "inherit", color: "#171b1f", background: "#faf9f7", textAlign: "right" }} />
                {unit && <span style={{ fontSize: 13, color: "#62686e" }}>{unit}</span>}
              </label>
            </div>
          );
        })}
      </div>
      <div style={{ fontSize: 12.5, color: "#62686e", marginTop: 12, lineHeight: 1.45 }}>Une courte séance test (échauffement puis le test, environ 30 minutes) est ajoutée au Programme. Le résultat noté dedans met à jour la fiche.</div>
      {err && <div role="alert" style={{ fontSize: 13, color: "#d44000", marginTop: 10 }}>{err}</div>}
      <button type="button" onClick={apply} disabled={busy || !sel.length}
        style={{ width: "100%", height: 52, marginTop: 16, borderRadius: 14, border: 0, background: "linear-gradient(180deg,#f04a08,#d44000)", color: "#fff", fontFamily: "inherit", fontSize: 15.5, fontWeight: 800, cursor: "pointer", opacity: busy || !sel.length ? 0.6 : 1 }}>
        {busy ? "Ajout…" : sel.length > 1 ? `Planifier pour ${sel.length} sportifs` : "Planifier le test"}
      </button>
    </BottomSheet>
  );
}
