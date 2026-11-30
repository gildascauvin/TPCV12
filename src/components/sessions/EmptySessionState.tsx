"use client";

import { getSessionTemplates } from "@/lib/sessionTemplates";
import { openProgramSheet } from "@/lib/programSheet";

interface Props {
  sport: string | null;
  label: string;
  onAdd: (suggestedName: string) => void;
}

export default function EmptySessionState({ sport, label, onAdd }: Props) {
  const suggested = sport ? getSessionTemplates(sport)[0][0] : "Séance qualité";
  return (
    <div style={{
      textAlign: "center", padding: "28px 20px",
      border: "0.5px dashed rgba(212,64,0,.28)",
      borderRadius: 24, background: "#fff",
      marginBottom: 10,
    }}>
      <div style={{ fontSize: 32, marginBottom: 10 }}>📅</div>
      <div style={{ fontFamily: "var(--font-display)", fontSize: 15, fontWeight: 700, color: "#171b1f", marginBottom: 4, letterSpacing: "-0.02em" }}>
        Aucune séance cette semaine
      </div>
      <div style={{ fontSize: 12, color: "#8a8f94", marginBottom: 16 }}>
        Suggéré : "{suggested}"
      </div>
      <button
        onClick={() => onAdd(suggested)}
        style={{
          width: "100%", height: 48, borderRadius: 16,
          background: "linear-gradient(180deg,#f04a08,#d44000)",
          color: "#fff", border: "none", fontSize: 14, fontWeight: 900,
          cursor: "pointer", boxShadow: "0 8px 20px rgba(212,64,0,.26)",
        }}
      >
        + {label} →
      </button>

      {/* La bibliothèque s'ouvre sur place, dans la feuille des programmes du Planning (30/11, Gildas). */}
      <button
        type="button"
        onClick={() => openProgramSheet(h => { window.location.href = h; })}
        style={{ width: "100%", cursor: "pointer", fontFamily: "inherit",
          display: "flex", alignItems: "center", justifyContent: "space-between",
          marginTop: 12, padding: "12px 14px",
          background: "#f7f8f9", borderRadius: 16,
          border: "1px solid rgba(0,0,0,.08)", textDecoration: "none",
          transition: "background .14s",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 20 }}>📚</span>
          <div style={{ textAlign: "left" }}>
            <div style={{ fontFamily: "var(--font-mono), monospace", fontSize: 12, fontWeight: 700, color: "#171b1f", lineHeight: 1.2 }}>Bibliothèque — 36 programmes testés</div>
            <div style={{ fontSize: 11, color: "#8a8f94", marginTop: 2 }}>Explorer les programmes →</div>
          </div>
        </div>
        <span style={{ fontSize: 16, color: "#8a8f94" }}>›</span>
      </button>
    </div>
  );
}
