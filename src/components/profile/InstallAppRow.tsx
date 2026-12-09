"use client";

import { useEffect } from "react";
import posthog from "@/lib/ph";
import { useInstallMode, runInstall } from "@/lib/pwaInstall";
import { CLR, FS, FW, RADIUS, GRAD, FONT } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

/* Profil : accès permanent à l'installation (la checklist disparaît une fois terminée). */
export default function InstallAppRow() {
  const mode = useInstallMode();

  useEffect(() => {
    if (mode) posthog.capture("pwa_install_cta_viewed", { surface: "profile", mode });
  }, [mode]);

  if (!mode) return null;

  return (
    <div style={{ background: "#fff", border: "1px solid rgba(0,0,0,.08)", borderRadius: RADIUS.card, padding: "16px 16px", marginBottom: 22 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
        <div style={{ minWidth: 0 }}>
          <div style={{ fontFamily: FONT.mono, fontSize: FS.md, fontWeight: FW.bold, color: CLR.ink }}>📲 Application</div>
          <div style={{ fontSize: FS.sm, color: CLR.muted, marginTop: 2 }}>
            {mode === "app_store" ? "Télécharge ThePerfClub sur l'App Store" : mode === "play_store" ? "Télécharge ThePerfClub sur Google Play" : "Installe ThePerfClub sur ton écran d'accueil"}
          </div>
        </div>
        <button
          onClick={() => runInstall("profile")}
          style={{ ...buttonStyle("primary", "sm"), flexShrink: 0 }}
        >
          Installer
        </button>
      </div>
    </div>
  );
}
