"use client";
/* Banc d'essai des cas récup × charge (16/12, Gildas : « une page de sandbox pour tester les différents cas »).
   Les vrais composants (anneau du soir, conseil, carte « Ta récupération »), pilotés par des réglages : récup
   d'aujourd'hui, pronostic de demain, repos ou séance faite et son ressenti, vue sportif ou coach. Rien n'est écrit. */
import { useState } from "react";
import DecisionRing, { ringArrive } from "@/components/sessions/DecisionRing";
import { flyToRing } from "@/lib/flyToken";
import EveningBlock, { type SessionFeel } from "@/components/today/EveningBlock";
import { RECUP_NORM, atNorm, eveningKicker, statusFromValue } from "@/lib/recupRing";
import type { Forecast } from "@/lib/forecast";
import WeekCard from "@/components/objectives/WeekCard";
import { ON_TRACK_DAYS, LATE_TRACK_DAYS, type Progression } from "@/lib/progressionCurve";
import { DARK_CARD_BG, FONT, FS, FW, LS, RADIUS, TYPE } from "@/lib/theme";

type Case = { label: string; today: number; tomorrow: number; rest: boolean; feel: SessionFeel; causes: boolean };
const CASES: Case[] = [
  { label: "Repos, fatigué → remonte à la norme", today: 5.2, tomorrow: 7.6, rest: true, feel: null, causes: false },
  { label: "Repos, frais → frais", today: 7.5, tomorrow: 7.8, rest: true, feel: null, causes: false },
  { label: "Séance plus dure, frais → fatigué", today: 7.6, tomorrow: 5.5, rest: false, feel: "harder", causes: true },
  { label: "Séance comme prévu, en forme → encore mieux", today: 9.2, tomorrow: 9.6, rest: false, feel: "asplanned", causes: false },
  { label: "Séance plus facile, fatigué → frais", today: 5.5, tomorrow: 7.4, rest: false, feel: "easier", causes: false },
  { label: "Soirée arrosée, en forme → fatigué", today: 9.2, tomorrow: 5.5, rest: true, feel: null, causes: true },
];

const forecastOf = (c: Case): Forecast => ({
  trend: c.tomorrow > c.today + 0.15 ? "up" : c.tomorrow < c.today - 0.15 ? "down" : "flat", days: 1, personal: true, scale: 1, rate: 1,
  predicted: c.tomorrow,
  /* La séance du jour toujours listée, son poids selon le ressenti (comme computeForecast). */
  causes: [
    ...(c.rest ? [] : [{ key: "session", emoji: "🔥", label: "Squat lourd", detail: c.feel === "harder" ? "très dure" : c.feel === "easier" ? "modérée" : "dure", delta: c.feel === "harder" ? -5 : c.feel === "easier" ? -1 : -3, personal: false }]),
    ...(c.causes ? [{ key: "alcohol", emoji: "🍷", label: "Alcool", delta: -6, personal: true, logId: "x1" }] : []),
  ],
  boosts: [
    { key: "walk", emoji: "🚶", label: "Marche détente", impact: 2, personal: true, rateGain: 0.1 },
    { key: "stretching", emoji: "🧘", label: "Stretching", impact: 1.5, personal: false, rateGain: 0.1 },
  ],
});

export default function CasSandbox() {
  const [c, setC] = useState<Case>(CASES[0]);
  const [coach, setCoach] = useState(false);
  const [lagR, setLagR] = useState(3), [lagC, setLagC] = useState(1);
  const iso = new Date().toISOString().slice(0, 10), lag = lagR + lagC;
  const prog = { status: lag > LATE_TRACK_DAYS ? "late" : lag > ON_TRACK_DAYS ? "slight" : "ok", lagDays: lag, split: { recup: lagR, charge: lagC },
    today: iso, start: new Date(Date.now() - 60 * 864e5).toISOString().slice(0, 10), goods: [],
    /* Exemple : deux soirées arrosées côté récup ; côté charge, un rythme de 3 séances par semaine sur 4 semaines, 9 faites (voir sessions). */
    drops: [{ date: iso, grp: "alcohol" }, { date: iso, grp: "alcohol" }], perWeek: 3, weeks: [], days: [] } as unknown as Progression;
  const f = forecastOf(c), status = statusFromValue(c.tomorrow), today = statusFromValue(c.today);
  const set = (patch: Partial<Case>) => setC(x => ({ ...x, ...patch }));
  const field: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10, fontSize: FS.sm, color: "rgba(255,255,255,.8)" };
  const pill = (on: boolean): React.CSSProperties => ({ height: 32, padding: "0 12px", borderRadius: RADIUS.pill, cursor: "pointer", fontFamily: "inherit", fontSize: FS.sm, fontWeight: FW.bold,
    border: `1px solid ${on ? "rgba(255,255,255,.55)" : "rgba(255,255,255,.14)"}`, background: on ? "rgba(255,255,255,.10)" : "transparent", color: "#fff" });

  return (
    <div style={{ background: DARK_CARD_BG, minHeight: "100vh", color: "#fff", padding: "24px 16px 80px" }}>
      <div style={{ maxWidth: 1080, margin: "0 auto", display: "grid", gridTemplateColumns: "minmax(0, 340px) minmax(0, 1fr)", gap: 32 }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.heavy, letterSpacing: LS.tight }}>Cas récup × charge</div>
          <div style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.55)" }}>Cas types</div>
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {CASES.map(x => <button key={x.label} type="button" onClick={() => setC(x)} style={{ ...pill(c.label === x.label), textAlign: "left", height: "auto", padding: "8px 12px" }}>{x.label}</button>)}
          </div>
          <div style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.55)", marginTop: 8 }}>Réglages</div>
          <label style={field}>Récup aujourd&apos;hui <input type="range" min={1} max={10} step={0.1} value={c.today} onChange={e => set({ today: +e.target.value, label: "" })} style={{ flex: 1 }} /><b style={{ fontFamily: FONT.mono }}>{c.today.toFixed(1)}</b></label>
          <label style={field}>Pronostic demain <input type="range" min={1} max={10} step={0.1} value={c.tomorrow} onChange={e => set({ tomorrow: +e.target.value, label: "" })} style={{ flex: 1 }} /><b style={{ fontFamily: FONT.mono }}>{c.tomorrow.toFixed(1)}</b></label>
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.5)" }}>Ta norme : 50 sur 100 (difficulté {RECUP_NORM.toFixed(1)})</div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {([["Repos", true, null], ["Plus dure", false, "harder"], ["Comme prévu", false, "asplanned"], ["Plus facile", false, "easier"]] as const).map(([l, r, fe]) => (
              <button key={l} type="button" onClick={() => set({ rest: r, feel: fe, label: "" })} style={pill(c.rest === r && c.feel === fe)}>{l}</button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" onClick={() => set({ causes: !c.causes, label: "" })} style={pill(c.causes)}>🍷 Alcool noté</button>
            <button type="button" onClick={() => setCoach(v => !v)} style={pill(coach)}>Vue coach</button>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 18 }}>
          <div style={{ width: "100%", maxWidth: 420, paddingTop: 36 }}>
            <DecisionRing key={`${c.today}-${c.tomorrow}`} zoneLow={1} zoneHigh={2} value={1} readOnly onChange={() => {}} hideHint fluid field
              breath={!atNorm(c.tomorrow) ? "low" : "flat"} centerTitle={status}
              recup={{ value: c.tomorrow, projected: true, mark: c.today, he: coach, kicker: eveningKicker(c.today, c.tomorrow), momentKey: "evening", ms: 900 }} />
          </div>
          <div style={{ maxWidth: 460 }}>
            <EveningBlock part="advice" forecast={f} status={status} feel={c.feel} rest={c.rest} today={today} he={coach} />
          </div>
          <div style={{ width: "100%", maxWidth: 460 }}>
            <EveningBlock part="card" forecast={f} status={status} feel={c.feel} rest={c.rest} today={today} he={coach}
              sessionLink={c.rest ? null : { label: "WOD Fran · faite", onClick: () => {} }}
              onLog={coach ? undefined : () => {}} onAddBoost={(key, el) => flyToRing(el, f.boosts.find(b => b.key === key)?.impact ?? 0, () => ringArrive(0.5))} onRemoveLog={() => {}} onAddSession={c.rest ? () => {} : undefined} />
          </div>
          <div style={{ width: "100%", maxWidth: 460, marginTop: 24, borderTop: "1px solid rgba(255,255,255,.12)", paddingTop: 20 }}>
            <div style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.55)", marginBottom: 10 }}>Progression · d&apos;où vient le retard</div>
            <label style={field}>Part récup <input type="range" min={0} max={8} step={0.5} value={lagR} onChange={e => setLagR(+e.target.value)} style={{ flex: 1 }} /><b style={{ fontFamily: FONT.mono }}>{lagR} j</b></label>
            <label style={field}>Part charge <input type="range" min={0} max={8} step={0.5} value={lagC} onChange={e => setLagC(+e.target.value)} style={{ flex: 1 }} /><b style={{ fontFamily: FONT.mono }}>{lagC} j</b></label>
            <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.black, textAlign: "center", margin: "16px 0 8px" }}>
              {prog.status === "ok" ? "Dans les temps." : `${Math.max(1, Math.round(lag))} jour${Math.round(lag) > 1 ? "s" : ""} de retard`}
            </div>
            <WeekCard prog={prog} sessions={Array.from({ length: 9 }, (_, k) => ({ date: new Date(Date.now() - k * 3 * 864e5).toISOString().slice(0, 10), done: true, rpe: 6, duration: 60 }))} wellness={[]} he={coach} who="Thomas" />
          </div>
          <a href="/sandbox/objectifs?progression=1" style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.7)" }}>Voir la page Progression ›</a>
        </div>
      </div>
    </div>
  );
}
