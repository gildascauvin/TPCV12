"use client";
import { CLR, FS, FW, RADIUS, alpha } from "@/lib/theme";

/* « + Ajouter une séance » en pointillés : le CTA des jours du Planning, repris sous la carte « Ce soir » de l'Accueil (16/12). */
export const ADD_SESSION_DASHED: React.CSSProperties = {
  border: `0.5px dashed ${alpha(CLR.accent, 0.32)}`, color: CLR.accent, background: "#fff", borderRadius: RADIUS.control,
  padding: "9px 8px", textAlign: "center", fontSize: FS.xs, cursor: "pointer", fontWeight: FW.bold,
};

export default function AddSessionDashed({ onClick, style }: { onClick: () => void; style?: React.CSSProperties }) {
  return (
    <button type="button" onClick={e => { e.stopPropagation(); onClick(); }}
      style={{ ...ADD_SESSION_DASHED, width: "100%", fontFamily: "inherit", ...style }}>
      + Ajouter une séance
    </button>
  );
}
