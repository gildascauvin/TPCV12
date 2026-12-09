"use client";
import { CLR, RADIUS, alpha } from "@/lib/theme";

/* Un seul modèle de feuille du bas (30/11/2026, Gildas : « un modèle partout, le meilleur en UX ») : celui de Today
   (HomeSheet). Coins 24, pas de contour, une ombre portée vers le haut, une poignée 42×5 dans une zone de 28 px
   qu'on attrape (glisser vers le bas = fermer, hook useSheetDismiss). Le fond reste celui du contenu (clair par
   défaut ; sombre pour la série et l'offre de sortie, dessinées pour le sombre). */

export const SHEET_RADIUS = "24px 24px 0 0";
export const SHEET_SHADOW = "0 -18px 44px rgba(0,0,0,.45)";
/** Voile derrière une feuille modale, et entrée commune. */
export const SHEET_BACKDROP = alpha(CLR.night, 0.55);
export const SHEET_IN = "sheetInUp .28s cubic-bezier(.32,.72,0,1)";
/** Feuilles de choix (série, suivre un objectif, modifier, offre de sortie, aide d'un test) : étroites sur grand écran. */
export const SHEET_NARROW = "min(520px, 100vw)";

export function SheetGrip({ dark = false, handle }: { dark?: boolean; handle?: Record<string, unknown> & { style?: React.CSSProperties } }) {
  const { style: hs, ...h } = handle ?? {};
  return (
    <div {...h} aria-hidden style={{ flexShrink: 0, height: 28, display: "flex", alignItems: "center", justifyContent: "center", touchAction: "none", cursor: "grab", ...hs }}>
      <span style={{ width: 42, height: 5, borderRadius: RADIUS.pill, background: dark ? "rgba(255,255,255,.25)" : "rgba(0,0,0,.18)" }} />
    </div>
  );
}

/** La croix de toutes les feuilles du bas (30/11/2026) : rond 32 px, ✕ dessiné (pas un caractère, rendu identique
 *  partout), fond légèrement teinté. Par défaut posée en haut à droite de la feuille (`floating`) ; dans un en-tête,
 *  `floating={false}`. */
export function SheetClose({ onClose, dark = false, floating = true, label = "Fermer" }: { onClose: () => void; dark?: boolean; floating?: boolean; label?: string }) {
  return (
    <button type="button" aria-label={label} onPointerDown={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); onClose(); }}
      style={{
        ...(floating ? { position: "absolute" as const, top: 10, right: 14, zIndex: 2 } : { alignSelf: "center" }),
        width: 32, height: 32, borderRadius: "50%", border: 0, padding: 0, display: "grid", placeItems: "center", flexShrink: 0, cursor: "pointer",
        background: dark ? "rgba(255,255,255,.1)" : "rgba(0,0,0,.06)", color: dark ? "#fff" : CLR.ink,
      }}>
      <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden><path d="M1.5 1.5l9 9M10.5 1.5l-9 9" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
    </button>
  );
}
