"use client";

import { useEffect } from "react";
import posthog from "@/lib/ph";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, FONT } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

interface Props {
  mode: "athlete" | "coach";
  onClose: () => void;
}

export default function WelcomeModal({ mode, onClose }: Props) {
  const { close, exitClass } = useExitAnimation(onClose);
  useEffect(() => {
    posthog.capture("welcome_modal_viewed", { mode });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function handleClose() {
    posthog.capture("welcome_modal_closed", { mode });
    close();
  }

  return (
    <div className={exitClass} style={{ position: "fixed", inset: 0, zIndex: 2147483100, display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "rgba(0,0,0,0.72)", backdropFilter: "blur(16px)" }}>
      <div style={{ background: "#fff", borderRadius: RADIUS.card, padding: 28, width: "100%", maxWidth: 420, boxShadow: SHADOW.modal }}>
        {mode === "athlete" ? (
          <>
            <div style={{ fontSize: FS["7xl"], textAlign: "center", marginBottom: 10 }}>🎯</div>
            <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.bold, letterSpacing: LS.tight, color: CLR.ink, lineHeight: 1.2, textAlign: "center", marginBottom: 14 }}>
              Ton espace est prêt
            </div>
            <div style={{ fontSize: FS.md, color: CLR.text2, lineHeight: 1.65, marginBottom: 24, textAlign: "center" }}>
              On a pré-rempli ton historique avec des données réalistes — séances passées, récupération, séances à venir — calibrées sur ton niveau et ton sport.
              <br /><br />
              C&apos;est un point de départ pour que tu te projettes. Tout est remplaçable et personnalisable dès maintenant.
            </div>
          </>
        ) : (
          <>
            <div style={{ fontSize: FS["7xl"], textAlign: "center", marginBottom: 10 }}>🏆</div>
            <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.bold, letterSpacing: LS.tight, color: CLR.ink, lineHeight: 1.2, textAlign: "center", marginBottom: 14 }}>
              Bienvenue dans ton coach control
            </div>
            <div style={{ fontSize: FS.md, color: CLR.text2, lineHeight: 1.65, marginBottom: 24, textAlign: "center" }}>
              On a peuplé ton espace avec 5 sportifs fictifs — différents niveaux, différentes alertes — pour que tu vois le produit en action dès maintenant.
              <br /><br />
              Ces sportifs disparaissent dès que tu invites les tiens. À toi de jouer.
            </div>
          </>
        )}
        <button
          onClick={handleClose}
          style={buttonStyle("primary", "lg", { full: true })}
        >
          C&apos;est parti →
        </button>
      </div>
    </div>
  );
}
