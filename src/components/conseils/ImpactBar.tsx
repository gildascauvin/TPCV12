"use client";
import { CLR, FS, FW, RADIUS, FONT } from "@/lib/theme";

/* Impact d'un comportement (aide / neutre / pénalise), sorti de HomeAnalyticsSections le 2026-11-03
   pour être partagé avec les leviers du bilan sans charger tout l'onglet Récupération. */
export function behaviorStatus(impact: number) {
  const isPositive = impact > 0;
  const isNeutral  = Math.abs(impact) < 0.3;
  const color      = isNeutral ? "rgba(255,255,255,.35)" : isPositive ? CLR.success : CLR.alert;
  const impactStr  = isNeutral ? "0 pt" : `${impact > 0 ? "+" : ""}${impact.toFixed(1)} pts`;
  const statusLabel = isNeutral ? "Neutre" : isPositive ? "Aide" : "Pénalise";
  return { isPositive, isNeutral, color, impactStr, statusLabel };
}

/* Barre divergente de l'impact (aide à droite, pénalise à gauche), partagée avec les leviers du bilan
   (2026-11-03, Gildas : « utiliser en illu les jauges des corrélations de comportements »). */
export function ImpactBar({ impact, maxAbs }: { impact: number; maxAbs: number }) {
  const { isPositive, isNeutral, color } = behaviorStatus(impact);
  const width = Math.min(50, Math.abs(impact) / maxAbs * 50);
  return (
    <div style={{ position: "relative" as const, height: 12, background: "rgba(255,255,255,.10)", borderRadius: RADIUS.chip }}>
      <div style={{ position: "absolute" as const, left: "50%", top: -3, bottom: -3, width: 2, background: "rgba(255,255,255,.4)", transform: "translateX(-1px)" }} />
      {!isNeutral && (
        <div style={{ position: "absolute" as const, top: 0, height: "100%", borderRadius: RADIUS.chip, background: color, ...(isPositive ? { left: "50%", width: `${width}%` } : { right: "50%", width: `${width}%` }) }} />
      )}
    </div>
  );
}
export function impactPill(impact: number, text: string) {
  const { color, statusLabel } = behaviorStatus(impact);
  return <span style={{ fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold, padding: "4px 9px", borderRadius: RADIUS.card, flexShrink: 0, whiteSpace: "nowrap" as const, color, background: `${color}26` }}>{statusLabel} {text}</span>;
}


/* Une ligne « ce qui pèse / ce qui aide » avec sa jauge (15/12, Gildas : « reprendre ce type de jauge ») : pronostic de
   l'Accueil et « Ce qui a compté » d'Objectifs, même gabarit que les leviers du bilan. Le côté de la barre et le mot
   disent le sens, pas seulement la couleur. */
export function ImpactRow({ icon, label, note, word, impact, maxAbs, trailing }: {
  icon: string; label: string; note?: string | null; word: string; impact: number; maxAbs: number; trailing?: React.ReactNode;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "9px 0" }}>
      <div aria-hidden style={{ width: 32, height: 32, borderRadius: RADIUS.chip, background: "rgba(255,255,255,.08)", display: "grid", placeItems: "center", fontSize: FS.xl, flexShrink: 0 }}>{icon}</div>
      <div style={{ minWidth: 0, flex: 1, display: "flex", flexDirection: "column", gap: 6 }}>
        <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
          <span style={{ minWidth: 0, fontSize: FS.md, fontWeight: FW.heavy, color: "#fff" }}>{label}{note && <span style={{ marginLeft: 6, fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.semibold, color: "rgba(255,255,255,.45)" }}>{note}</span>}</span>
          <span style={{ fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold, color: "rgba(255,255,255,.6)", whiteSpace: "nowrap" }}>{word}</span>
        </div>
        <ImpactBar impact={impact} maxAbs={maxAbs} />
      </div>
      {trailing}
    </div>
  );
}
