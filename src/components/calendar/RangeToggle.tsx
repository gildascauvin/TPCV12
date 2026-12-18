"use client";
import { FONT, FS, FW, LS, RADIUS } from "@/lib/theme";

export type RangeMode = "week" | "month" | "quarter";

const OPTIONS: { key: RangeMode; label: string }[] = [
  { key: "week", label: "1 sem." },
  { key: "month", label: "1 mois" },
  { key: "quarter", label: "3 mois" },
];

/* Légende de période SOUS chaque graphique (13/12/2026, Gildas, inspiré de Coinbase) : les crans répartis sur
   toute la largeur, l'actif entouré d'une pilule (forme + couleur, jamais la couleur seule). Remplace le segment
   7 j / 28 j / 90 j posé au-dessus des graphiques. Générique : la courbe d'Objectifs a ses propres crans. */
/* compact (18/12, Gildas, comme le POC) : collée sous l'axe, en petit mono, pour ne pas ressembler aux pastilles de séries posées dessous. */
export function RangeLegend<K extends string>({ options, value, onChange, label = "Période du graphique", compact = false }: {
  options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label?: string; compact?: boolean;
}) {
  return (
    <div role="group" aria-label={label} onClick={e => e.stopPropagation()}
      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4, marginTop: compact ? 4 : 10 }}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => onChange(o.key)}
            style={{
              height: compact ? 26 : 34, minWidth: compact ? 0 : 56, padding: compact ? "0 10px" : "0 12px", borderRadius: RADIUS.pill, border: "none", cursor: "pointer",
              background: on ? "rgba(255,255,255,.08)" : "transparent",
              boxShadow: on ? `inset 0 0 0 ${compact ? 1 : 1.5}px rgba(255,255,255,${compact ? ".5" : ".85"})` : "none",
              fontFamily: compact ? FONT.mono : "inherit", fontSize: compact ? FS.xs : FS.sm, fontWeight: compact ? FW.bold : FW.heavy,
              letterSpacing: compact ? LS.wide : undefined, color: on ? "#fff" : compact ? "rgba(255,255,255,.5)" : "rgba(255,255,255,.6)", whiteSpace: "nowrap",
              WebkitTapHighlightColor: "transparent",
            }}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

/* Charge / Récupération (/today, /coach, fiche sportif) : 1 semaine, 1 mois, 3 mois. */
export default function RangeToggle({ mode, onChange, compact = false }: { mode: RangeMode; onChange: (m: RangeMode) => void; compact?: boolean }) {
  return <RangeLegend options={OPTIONS} value={mode} onChange={onChange} compact={compact} />;
}
