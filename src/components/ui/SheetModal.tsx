"use client";

import { createPortal } from "react-dom";
import { useEffect, useState } from "react";
import { useBreakpoint, sheetWidth, SHEET_OPEN_H } from "@/hooks/useBreakpoint";
import { useSheetDismiss } from "@/hooks/useSheetDismiss";
import { SHEET_RADIUS, SHEET_SHADOW, SheetClose, SHEET_BACKDROP, SHEET_IN } from "@/components/ui/sheetFrame";
import { CLR, RADIUS } from "@/lib/theme";

/* Feuille du bas modale, claire (P4, 29/11/2026) : même gabarit que la feuille du bandeau et que
   « Ta destination » tirée (sheetWidth, SHEET_OPEN_H). Fond = ferme. Le pied (CTA) reste visible. */
export default function SheetModal({ label, onClose, children, footer }: {
  label: string; onClose: () => void; children: React.ReactNode; footer?: React.ReactNode;
}) {
  const { isMd, isLg } = useBreakpoint();
  const [ready, setReady] = useState(false);
  const drag = useSheetDismiss(onClose, ready);
  useEffect(() => { setReady(true); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  if (!ready) return null;
  return createPortal(
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 2147483100, background: SHEET_BACKDROP, display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
      <div role="dialog" aria-modal="true" aria-label={label} style={{
        width: sheetWidth(isMd, isLg), maxWidth: "100vw", height: SHEET_OPEN_H, background: CLR.page, color: CLR.ink,
        borderRadius: SHEET_RADIUS, boxShadow: SHEET_SHADOW, display: "flex", flexDirection: "column", overflow: "hidden",
        animation: SHEET_IN, ...drag.style,
      }}>
        {/* Un retour visible (29/11, « pas moyen de faire retour ») : ✕ en haut à droite, en plus de la poignée, du fond et d'Échap. */}
        <div style={{ flexShrink: 0, position: "relative" }}>
          <button type="button" aria-label="Fermer" {...drag.handle} style={{ border: 0, background: "none", height: 28, padding: 0, display: "flex", alignItems: "center", justifyContent: "center", width: "100%", ...drag.handle.style }}>
            <span aria-hidden style={{ display: "block", width: 42, height: 5, borderRadius: RADIUS.pill, background: "rgba(0,0,0,.18)" }} />
          </button>
          <SheetClose onClose={onClose} />
        </div>
        <div ref={drag.contentRef} style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", padding: "8px 18px 20px" }}>{children}</div>
        {footer && <div style={{ flexShrink: 0, padding: "12px 18px calc(16px + env(safe-area-inset-bottom,0px))", borderTop: "1px solid rgba(0,0,0,.06)", background: CLR.page }}>{footer}</div>}
      </div>
    </div>,
    document.body,
  );
}
