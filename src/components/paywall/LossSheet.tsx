"use client";

/* Paywall v2 (2026-10-30) : feuille à la fermeture du paywall là où il n'y a pas d'offre de sortie
   (offre déjà vue ; dans les apps tant que l'offre de sortie native n'existe pas). Formulée comme une perte, sans prix ni blocage : « Quitter » ferme
   toujours. Rendue dans <body>, comme ExitOffer. */

import { useEffect } from "react";
import { createPortal } from "react-dom";
import { useSheetDismiss } from "@/hooks/useSheetDismiss";
import { SheetGrip, SHEET_RADIUS, SHEET_SHADOW, SHEET_BACKDROP, SHEET_IN, SHEET_NARROW } from "@/components/ui/sheetFrame";
import { CLR, FS, FW, LS, RADIUS, FONT } from "@/lib/theme";

/* Une fois par jour au plus : le paywall de l'app revient à chaque fonction payante touchée. Mode test (?dbgstep) :
   à chaque fermeture. */
const DAY_KEY = "tpc_loss_sheet_day";
export function lossSheetDue(): boolean {
  try {
    if (new URLSearchParams(window.location.search).has("dbgstep")) return true;
    return localStorage.getItem(DAY_KEY) !== new Date().toDateString();
  } catch { return false; }
}
export function markLossSheetSeen() {
  try { localStorage.setItem(DAY_KEY, new Date().toDateString()); } catch { /* stockage bloqué */ }
}

/* Enjeu de l'onboarding (2026-10-31, chantier douleur) : ses propres réponses, pas des chiffres
   d'illustration. Sportif : séances jusqu'à son échéance (deadlineLabel) ou sur 3 mois ; coach : séances par
   semaine de son groupe. Absent (paywall de l'app) : textes génériques. */
export type LossStake = { sessions?: number; deadlineLabel?: string; perWeek?: number };

export default function LossSheet({ mode, onStay, onLeave, stake }: { mode: "athlete" | "coach"; onStay: () => void; onLeave: () => void; stake?: LossStake }) {
  const coach = mode === "coach";
  /* Douleur conséquence, pas symptôme (skill storytelling-tpc, 2026-10-31) : il perd son objectif, pas sa séance de demain. */
  const title = coach
    ? "Tu reviens à l'œil. Et aux blessures qu'on voit trop tard."
    : stake?.deadlineLabel ? "Tu prépares ton échéance au feeling." : "Tu reviens au feeling. Et au même plateau.";
  const keeps = coach
    ? "Tu gardes tes programmes et les points forme de ton groupe. Les décisions, le radar et les bilans s'arrêtent ici."
    : "Tu gardes ton programme et ton point forme. Les décisions du jour et tes bilans s'arrêtent ici.";
  const lead = coach
    ? (stake?.perWeek ? `${stake.perWeek} séances par semaine dans ton groupe, décidées sans savoir qui est cuit. ` : "")
    : stake?.sessions ? `${stake.deadlineLabel ? `D'ici le ${stake.deadlineLabel}` : "Sur 3 mois"}, ${stake.sessions} séances décidées sans savoir si tu pouvais pousser. ` : "";
  const drag = useSheetDismiss(onStay);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onStay(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onStay]);
  return createPortal(
    <div onClick={e => { if (e.target === e.currentTarget) onStay(); }} style={{ position: "fixed", inset: 0, zIndex: 2147483600, background: SHEET_BACKDROP, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div style={{ width: SHEET_NARROW, background: CLR.ink, color: "#fff", borderRadius: SHEET_RADIUS, boxShadow: SHEET_SHADOW, padding: "0 20px max(20px, env(safe-area-inset-bottom))", animation: SHEET_IN, ...drag.style }} ref={drag.contentRef}>
        <SheetGrip dark handle={drag.handle} />
        <div style={{ height: 8 }} />
        <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.2 }}>
          {title}
        </div>
        <div style={{ fontSize: FS.md, lineHeight: 1.5, color: "rgba(255,255,255,.62)", marginTop: 8 }}>
          {lead}{keeps}
        </div>
        <div style={{ display: "grid", gap: 8, marginTop: 20 }}>
          <button onClick={onStay} style={{ height: 52, borderRadius: RADIUS.pill, border: 0, background: CLR.accent, color: "#fff", fontSize: FS.xl, fontWeight: FW.heavy, cursor: "pointer" }}>Garder mes 14 jours offerts</button>
          <button onClick={onLeave} style={{ height: 44, border: 0, background: "none", color: "rgba(255,255,255,.45)", fontSize: FS.md, fontWeight: FW.semibold, cursor: "pointer" }}>Quitter quand même</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
