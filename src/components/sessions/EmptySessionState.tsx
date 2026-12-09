"use client";

import { getSessionTemplates } from "@/lib/sessionTemplates";
import { openProgramSheet } from "@/lib/programSheet";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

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
      border: `0.5px dashed ${alpha(CLR.accent, 0.28)}`,
      borderRadius: RADIUS.card, background: "#fff",
      marginBottom: 10,
    }}>
      <div style={{ fontSize: FS["7xl"], marginBottom: 10 }}>📅</div>
      <div style={{ fontFamily: FONT.display, fontSize: FS.lg, fontWeight: FW.bold, color: CLR.ink, marginBottom: 4, letterSpacing: LS.tight }}>
        Aucune séance cette semaine
      </div>
      <div style={{ fontSize: FS.sm, color: CLR.muted, marginBottom: 16 }}>
        Suggéré : "{suggested}"
      </div>
      <button
        onClick={() => onAdd(suggested)}
        style={buttonStyle("primary", "md", { full: true })}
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
          background: CLR.surfaceAlt, borderRadius: RADIUS.block,
          border: "1px solid rgba(0,0,0,.08)", textDecoration: "none",
          transition: "background .14s",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: FS["3xl"] }}>📚</span>
          <div style={{ textAlign: "left" }}>
            <div style={{ fontFamily: FONT.mono, fontSize: FS.sm, fontWeight: FW.bold, color: CLR.ink, lineHeight: 1.2 }}>Bibliothèque — 36 programmes testés</div>
            <div style={{ fontSize: FS.xs, color: CLR.muted, marginTop: 2 }}>Explorer les programmes →</div>
          </div>
        </div>
        <span style={{ fontSize: FS.xl, color: CLR.muted }}>›</span>
      </button>
    </div>
  );
}
