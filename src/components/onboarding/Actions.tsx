"use client";

import { useBreakpoint } from "@/hooks/useBreakpoint";
import { CLR, FS, FW, RADIUS, GRAD, SHADOW } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

type Variant = "light" | "dark" | "modal-light" | "modal-dark";

interface Props {
  variant?: Variant;
  onNext: () => void;
  nextLabel: string;
  nextDisabled?: boolean;
  onSkip?: () => void;
  skipLabel?: string;
  caption?: string;
  /* Petit bouton "←" à gauche du CTA principal, dans la même rangée sticky (2026-08-17, réintroduit
     après avoir été supprimé partout le 2026-07-13 — retour explicite de Gildas, qui veut le bouton
     retour "à gauche du CTA sticky en bas", pas flottant en haut de l'écran comme un 1er essai).
     `undefined` par défaut : zéro impact sur les appelants qui ne le passent pas. */
  onBack?: () => void;
}

const PAGE_VARIANTS: Variant[] = ["light", "dark"];

const RECIPES: Record<Variant, React.CSSProperties> = {
  light:         { padding: "14px 20px calc(24px + env(safe-area-inset-bottom, 0px))", background: CLR.page },
  dark:          { padding: "14px 20px calc(24px + env(safe-area-inset-bottom, 0px))" },
  "modal-light": { padding: "20px 28px 20px", background: "#fff", flexShrink: 0 },
  "modal-dark":  { padding: "20px 28px 20px", background: CLR.ink, flexShrink: 0 },
};

export default function Actions({ variant = "light", onNext, nextLabel, nextDisabled = false, onSkip, skipLabel, caption, onBack }: Props) {
  const isDark = variant === "dark" || variant === "modal-dark";
  const isPage = PAGE_VARIANTS.includes(variant);
  const { isMd, isLg } = useBreakpoint();
  const maxWidth = isLg ? 720 : isMd ? 640 : 560;

  const backBtn = onBack && (
    <button
      onClick={onBack} aria-label="Retour"
      style={{
        width: 52, height: 52, borderRadius: RADIUS.block, flexShrink: 0, cursor: "pointer", fontSize: FS["2xl"],
        border: isDark ? "1.5px solid rgba(255,255,255,.18)" : "1.5px solid rgba(0,0,0,.10)",
        background: isDark ? "rgba(255,255,255,.06)" : "#fff",
        color: isDark ? "#fff" : CLR.ink,
      }}
    >←</button>
  );

  const button = (
    <button
      onClick={() => { if (!nextDisabled) onNext(); }}
      disabled={nextDisabled}
      style={{ ...buttonStyle("primary", "lg", { full: true }), minHeight: 52, opacity: nextDisabled ? 0.45 : 1 }}
    >
      {nextLabel}
    </button>
  );
  const row = backBtn
    ? <div style={{ display: "flex", gap: 10 }}>{backBtn}<div style={{ flex: 1 }}>{button}</div></div>
    : button;

  const captionEl = caption && (
    <div style={{ textAlign: "center", fontSize: FS.sm, color: isDark ? "rgba(255,255,255,.45)" : CLR.muted, fontWeight: FW.semibold, padding: "9px 0 0" }}>
      {caption}
    </div>
  );

  const skip = onSkip && (
    <button
      onClick={onSkip}
      style={{ display: "block", width: "100%", textAlign: "center", background: "none", border: "none", color: isDark ? "rgba(255,255,255,.45)" : CLR.muted, fontSize: FS.sm, fontWeight: FW.bold, cursor: "pointer", padding: "10px 0 0" }}
    >
      {skipLabel}
    </button>
  );

  if (isPage) {
    /* Steps pleine-page (dans OnboardingBackground) : ancré au vrai bas du viewport via position:fixed.
       "sticky" ne colle nulle part quand le contenu est plus court que l'écran (bug 2026-07-13) — OnboardingBackground.tsx
       réserve le padding-bottom nécessaire pour que ce footer ne masque jamais la fin du contenu défilant. */
    return (
      <div style={{ position: "fixed", left: 0, right: 0, bottom: 0, zIndex: 20, ...RECIPES[variant] }}>
        <div style={{ maxWidth, margin: "0 auto" }}>
          {row}
          {captionEl}
          {skip}
        </div>
      </div>
    );
  }

  return (
    <div style={{ ...RECIPES[variant] }}>
      {row}
      {captionEl}
      {skip}
    </div>
  );
}
