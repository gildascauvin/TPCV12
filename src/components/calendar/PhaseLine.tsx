"use client";

import type { DecisionCard } from "@/lib/decisionCard";
import { ExampleNote } from "@/components/conseils/MetricChart";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT, TYPE } from "@/lib/theme";

/* Ligne "Phase" de la carte décision (2026-09-29, POC `insight-du-jour`) — rendue dans le slot
   `actions` d'AlertBox, sous le titre et la ligne 2. Avant le ressenti du jour : moitié charge en
   clair, puis la vraie phrase floutée derrière le CTA (flou plutôt que cadenas). `onUnlock` absent
   (Coach Control : le coach ne remplit pas le ressenti à la place du sportif) = pas de flou ni de CTA. */
export default function PhaseLine({ phase, onUnlock, onEdit, example = false, coach = false, inCard = false }: {
  /* Dos du bloc qui pivote (FlipBlock, 06/11) : l'étiquette « Phase · X » est portée par la carte, pas de
     trait pointillé, texte au même format que le conseil. */
  inCard?: boolean;
  phase: NonNullable<DecisionCard["phase"]>;
  /* Phase d'EXEMPLE (2026-10-01) : tant que l'historique ne suffit pas aux onglets Charge/Récup
     (analyticsReady), la vraie phase n'aurait rien derrière. On montre celle de l'exemple, en clair
     et étiquetée, même règle que les charts. */
  example?: boolean;
  onUnlock?: () => void;
  /* Retour au formulaire de ressenti quand il est DÉJÀ rempli (2026-09-30) — un ✎ discret au bout
     de l'eyebrow. Nécessaire depuis que le ring et la ligne "Ressenti du jour" ont disparu de
     /today : tous les autres déclencheurs (ouverture auto du matin, garde avant de terminer une
     séance, le CTA flouté ci-dessous) ne partent que tant que le ressenti n'est PAS rempli, donc
     plus rien ne permettait de corriger un point forme après coup. Absent = rien de rendu (Coach
     Control : le coach ne remplit pas le ressenti à la place du sportif). */
  onEdit?: () => void;
  /* Perspective de la mention d'exemple ("Ta" / "Sa" vraie phase). */
  coach?: boolean;
}) {
  return (
    <div style={{ position: "relative", borderTop: inCard ? undefined : "1px dashed rgba(255,255,255,.2)", paddingTop: inCard ? 0 : 10, textAlign: "center" }}>
      {/* Mention d'exemple posée PAR-DESSUS la phase, comme sur les charts Charge/Récup. */}
      {example && <ExampleNote text={coach ? "Ses analyses arrivent après ~1 semaine de points forme et de séances." : "Tes analyses arrivent après ~1 semaine de points forme et de séances."} top="58%" />}
      {!inCard && (phase.title || onEdit) && (
        <div style={{ ...TYPE.eyebrowSm, display: "flex", justifyContent: "center", alignItems: "center", gap: 6, marginBottom: 5, color: "rgba(255,255,255,.6)" }}>
          {phase.title && <>
            Phase
            <span style={{ color: "#fff", background: "rgba(255,255,255,.14)", borderRadius: RADIUS.pill, padding: "1px 7px", letterSpacing: LS.wide }}>{phase.title}</span>
          </>}
          {onEdit && (
            <button
              onClick={onEdit}
              title="Modifier mon ressenti du jour"
              style={{ border: "none", background: "none", cursor: "pointer", padding: 0, color: "rgba(255,255,255,.45)", fontSize: FS.xs, lineHeight: 1 }}
            >
              ✎
            </button>
          )}
        </div>
      )}
      <div style={inCard ? { fontSize: FS.lg, lineHeight: 1.45, fontWeight: FW.semibold, color: "rgba(255,255,255,.85)", minHeight: example ? 64 : undefined, textWrap: "pretty" } as React.CSSProperties : { fontSize: FS.md, lineHeight: 1.5, fontWeight: FW.semibold, color: "rgba(255,255,255,.92)", minHeight: example ? 64 : undefined }}>{phase.text}</div>
      {phase.lockedText && onUnlock && (
        <div style={{ position: "relative", marginTop: 8, borderRadius: RADIUS.control, overflow: "hidden" }}>
          <div aria-hidden="true" style={{ filter: "blur(5px)", userSelect: "none", fontSize: FS.md, fontWeight: FW.semibold, lineHeight: 1.5, color: "rgba(255,255,255,.85)", padding: "4px 2px" }}>
            {phase.lockedText}
          </div>
          <div style={{ position: "absolute", inset: 0, display: "grid", placeContent: "center", background: alpha(CLR.night, 0.35) }}>
            <button
              onClick={onUnlock}
              style={{ border: "none", cursor: "pointer", color: "#fff", fontSize: FS.base, fontWeight: FW.heavy, borderRadius: RADIUS.pill, padding: "9px 16px", background: GRAD.cta, boxShadow: SHADOW.cta }}
            >
              Renseigner mon ressenti
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
