"use client";
import { FS, FW, RADIUS } from "@/lib/theme";

export type RangeMode = "week" | "month" | "quarter";

const OPTIONS: { key: RangeMode; label: string }[] = [
  { key: "week", label: "1 sem." },
  { key: "month", label: "1 mois" },
  { key: "quarter", label: "3 mois" },
];

/* Légende de période SOUS chaque graphique (13/12/2026, Gildas, inspiré de Coinbase) : les crans répartis sur
   toute la largeur, l'actif entouré d'une pilule (forme + couleur, jamais la couleur seule). Remplace le segment
   7 j / 28 j / 90 j posé au-dessus des graphiques. Générique : la courbe d'Objectifs a ses propres crans. */
export function RangeLegend<K extends string>({ options, value, onChange, label = "Période du graphique" }: {
  options: { key: K; label: string }[]; value: K; onChange: (k: K) => void; label?: string;
}) {
  return (
    <div role="group" aria-label={label} onClick={e => e.stopPropagation()}
      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 4, marginTop: 10 }}>
      {options.map(o => {
        const on = o.key === value;
        return (
          <button key={o.key} type="button" aria-pressed={on} onClick={() => onChange(o.key)}
            style={{
              height: 34, minWidth: 56, padding: "0 12px", borderRadius: RADIUS.pill, border: "none", cursor: "pointer",
              background: on ? "rgba(255,255,255,.08)" : "transparent",
              boxShadow: on ? "inset 0 0 0 1.5px rgba(255,255,255,.85)" : "none",
              color: on ? "#fff" : "rgba(255,255,255,.6)",
              fontFamily: "inherit", fontSize: FS.sm, fontWeight: FW.heavy, whiteSpace: "nowrap",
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
export default function RangeToggle({ mode, onChange }: { mode: RangeMode; onChange: (m: RangeMode) => void }) {
  return <RangeLegend options={OPTIONS} value={mode} onChange={onChange} />;
}
