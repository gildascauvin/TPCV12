"use client";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

/* Jour sans séance (onboarding in-app, 2026-10-01) : plus de séance démo, le jour vide devient une
   carte séance blanche (même habillage que TodaySessionCard) avec "+ Séance libre" (le bouton
   Importer a été retiré à la demande de Gildas). Utilisée sur /today,
   la carte "aujourd'hui" du Planning (variante `inline`, la colonne est déjà une carte blanche) et
   les cartes Coach Control. */
export default function EmptyDayCard({ onAddFree, perspective = "athlete", inline = false, todo, onProgram, discreet = false }: {
  /** Accueil et carte du sportif (16/12, Gildas) : plus de carte ni de gros bouton, une ligne de liens discrète. */
  discreet?: boolean;
  onAddFree: () => void;
  /* Lien discret vers Programmes sous le bouton principal (sportif). */
  onProgram?: () => void;
  perspective?: "athlete" | "coach";
  /** Sans habillage de carte : posée dans un conteneur déjà blanc (colonne du Planning). */
  inline?: boolean;
  /** Tag "À faire" de la checklist d'onboarding, posé au-dessus du titre. */
  todo?: React.ReactNode;
}) {
  const hint = perspective === "coach"
    ? "Repos, ou ajoute-lui une séance du jour."
    : "Repos, ou ajoute ta séance du jour.";
  if (discreet) {
    const link: React.CSSProperties = { border: "none", background: "none", padding: 0, cursor: "pointer", color: "inherit", fontFamily: "inherit", fontSize: FS.base, fontWeight: FW.heavy, textDecoration: "underline" };
    return (
      <div style={{ textAlign: "center", fontSize: FS.base, fontWeight: FW.semibold, lineHeight: 1.6, opacity: 0.75, padding: "6px 0 10px" }}>
        {todo}
        Pas de séance.{" "}
        <button type="button" onClick={e => { e.stopPropagation(); onAddFree(); }} style={link}>Ajouter une séance</button>
        {onProgram && <> ou <button type="button" onClick={e => { e.stopPropagation(); onProgram(); }} style={link}>démarrer un programme</button></>}
      </div>
    );
  }
  return (
    <div style={inline ? undefined : {
      background: "#fff", color: CLR.ink, border: `1px solid ${alpha(CLR.accent, 0.16)}`,
      boxShadow: "0 10px 28px rgba(0,0,0,.06)", borderRadius: RADIUS.card, padding: 16, marginBottom: 9,
    }}>
      {todo}
      <div style={{ fontFamily: FONT.display, fontSize: inline ? FS.md : FS["2xl"], fontWeight: FW.bold, letterSpacing: LS.tight, color: CLR.ink, marginBottom: 2 }}>
        Aucune séance aujourd'hui
      </div>
      <div style={{ fontSize: inline ? FS.xs : FS.sm, color: CLR.text2, marginBottom: 12, lineHeight: 1.45 }}>{hint}</div>
      <button type="button" onClick={e => { e.stopPropagation(); onAddFree(); }}
        style={buttonStyle("primary", "sm", { full: true })}>
        + Ajouter une séance
      </button>
      {onProgram && (
        <div style={{ textAlign: "center", marginTop: 10 }}>
          <button type="button" onClick={e => { e.stopPropagation(); onProgram(); }} style={{ border: "none", background: "none", cursor: "pointer", color: CLR.muted, fontSize: inline ? FS.xs : FS.sm, fontWeight: FW.bold, textDecoration: "underline", fontFamily: "inherit" }}>
            Ou démarrer un programme
          </button>
        </div>
      )}
    </div>
  );
}
