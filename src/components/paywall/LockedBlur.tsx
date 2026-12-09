"use client";

import { useEffect, useRef } from "react";
import posthog from "@/lib/ph";
import { markPrimingSource, sourceFromSurface } from "@/lib/primingSource";
import { CLR, FS, FW, RADIUS, alpha } from "@/lib/theme";

/* Freemium "dispositif éteint" (2026-09-30, POC https://claude.ai/artifact/GBoj2wydy4kK8N8skjTAwW) :
   ce qui entre (point forme, séances, programmes) est gratuit, ce qui sort (décision, analyses) est
   payant. Une sortie verrouillée garde son VRAI contenu, flouté, avec l'action par-dessus — jamais un
   cadenas sur la navigation (voir feedback flou plutôt que cadenas). `locked=false` = rendu brut. */
export default function LockedBlur({ locked, surface, onUnlock, title, sub, cta = "Activer l'ajustement", compact = false, light = false, bare = false, top = false, radius = 16, content, children }: {
  locked: boolean;
  /** Identifiant PostHog de l'emplacement (today_decision, coach_card, history…). */
  surface: string;
  onUnlock: () => void;
  title?: string;
  sub?: string;
  cta?: string;
  /** Bouton seul, plus petit — pour les blocs bas (chart, liste). */
  compact?: boolean;
  /** Posé sur une carte blanche (Planning) : voile et textes sombres. */
  light?: boolean;
  /** Flou seul, sans action — pour les éléments répétés (une ligne de liste) dont l'action vit
      déjà sur un bloc voisin, pour ne pas afficher N boutons identiques. */
  bare?: boolean;
  /** Bloc haut (onglet entier) : l'action se pose en haut plutôt qu'au milieu, hors écran. */
  top?: boolean;
  radius?: number;
  /** Contenu libre au-dessus du bouton, à la place de title/sub (compte à rebours du gratuit, 08/11). */
  content?: React.ReactNode;
  children: React.ReactNode;
}) {
  const tracked = useRef(false);
  useEffect(() => {
    if (locked && !tracked.current) {
      tracked.current = true;
      posthog.capture("locked_view", { surface });
    }
  }, [locked, surface]);

  if (!locked) return <>{children}</>;
  return (
    <div style={{ position: "relative", borderRadius: radius, overflow: "hidden" }}>
      <div aria-hidden="true" style={{ filter: "blur(14px)", opacity: .55, userSelect: "none", pointerEvents: "none" }}>
        {children}
      </div>
      {!bare && <div style={{
        position: "absolute", inset: 0, zIndex: 3, display: "flex", flexDirection: "column",
        alignItems: "center", justifyContent: top ? "flex-start" : "center", gap: 8, padding: top ? "72px 14px 14px" : 14, textAlign: "center",
        /* Pancarte (2026-10-02, POC GBoj2wydy4kK8N8skjTAwW) : posée directement sur le flou, sans
           voile ni fond ; le titre garde une ombre pour rester lisible. */
        background: light ? "rgba(255,255,255,.4)" : "transparent",
      }}>
        {content}
        {!content && title && <div style={{ fontSize: FS.lg, fontWeight: FW.heavy, color: light ? CLR.ink : "#fff", lineHeight: 1.25, maxWidth: 280, textShadow: light ? undefined : "0 2px 12px rgba(0,0,0,.6)" }}>{title}</div>}
        {!content && sub && <div style={{ fontSize: FS.base, fontWeight: FW.semibold, color: light ? CLR.text2 : "rgba(255,255,255,.75)", lineHeight: 1.4, maxWidth: 260 }}>{sub}</div>}
        <button
          onClick={e => { e.stopPropagation(); posthog.capture("unlock_click", { surface }); markPrimingSource(sourceFromSurface(surface)); onUnlock(); }}
          style={compact
            ? { border: "1px solid rgba(255,255,255,.25)", cursor: "pointer", color: "#fff", fontSize: FS.sm, fontWeight: FW.heavy, borderRadius: RADIUS.pill, padding: "7px 13px", background: alpha(CLR.night, 0.6) }
            : { border: "none", cursor: "pointer", color: "#fff", fontSize: FS.base, fontWeight: FW.heavy, borderRadius: RADIUS.pill, padding: "9px 16px", background: CLR.accent }}
        >
          {cta}
        </button>
      </div>}
    </div>
  );
}
