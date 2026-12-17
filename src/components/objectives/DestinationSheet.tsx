"use client";

import { lockBodyScroll } from "@/lib/scrollLock";
import { useEffect, useRef, useState } from "react";
import { useBreakpoint, sheetWidth, SHEET_OPEN_H } from "@/hooks/useBreakpoint";
import { SHEET_RADIUS, SHEET_SHADOW, SheetClose, SHEET_BACKDROP } from "@/components/ui/sheetFrame";
import { CLR, FS, FW, RADIUS } from "@/lib/theme";

/* Feuille du bas toujours visible (P4, 29/11/2026, façon Google Maps) : repliée au-dessus de la barre
   d'onglets, tirée à SHEET_OPEN_H. Même gabarit que la feuille du bandeau (sheetWidth). Utilisée pour
   « Ta destination » (sportif), « Sa destination » et « Objectifs du groupe » (coach). Le contenu
   (replié ou tiré) est fourni par la page : `children` est rendu dans la zone qui défile. */

// Zone de la barre d'onglets flottante : la feuille repliée n'y met rien.
export const NAV_CLEAR = "calc(92px + env(safe-area-inset-bottom,0px))";
// Repliée : en-tête (46) + contenu (104) + marge (10), au-dessus de la barre d'onglets.
/* Repliée : le titre et l'étape en cours (29/11 : plus de mini-cartes, la trajectoire doit rester visible). */
export const COLLAPSED = "calc(228px + env(safe-area-inset-bottom,0px))";
/** Marge à laisser sous le contenu de la page pour qu'il ne finisse pas sous la feuille repliée. */
export const UNDER_SHEET = `calc(${COLLAPSED} - 80px)`;

export default function DestinationSheet({ open, onOpenChange, title, sub, light = false, surface, scrollerRef, label, more = "tous les tests", collapsedH = COLLAPSED, narrow = false, children }: {
  /** Fond de la feuille (défaut : blanc en clair). */
  surface?: string;
  /** Largeur téléphone quelle que soit la fenêtre (onboarding, 07/12/2026). */
  narrow?: boolean;
  /** Hauteur repliée (défaut : titre + une carte). */
  collapsedH?: string;
  open: boolean; onOpenChange: (open: boolean) => void;
  title: React.ReactNode; sub: React.ReactNode; light?: boolean; label: string;
  /** Ce que la feuille tirée montre en plus, dit dans l'en-tête repliée. */
  more?: string;
  scrollerRef?: React.RefObject<HTMLDivElement>;
  children: React.ReactNode;
}) {
  const { isMd, isLg } = useBreakpoint();
  const own = useRef<HTMLDivElement>(null);
  const scroller = scrollerRef ?? own;
  const section = useRef<HTMLElement>(null);
  const probe = useRef<HTMLDivElement>(null);
  /* Glisser (30/11, Gildas : « le même comportement que Today ») : la feuille suit le doigt, puis s'ouvre ou se
     replie selon la distance et la vitesse. `dragH` = hauteur en cours de glisser (px), sinon null. */
  const [dragH, setDragH] = useState<number | null>(null);
  const drag = useRef<{ y: number; h: number; t: number; moved: boolean; lastY: number; lastT: number } | null>(null);
  const bounds = () => ({ min: probe.current?.offsetHeight ?? 150, max: window.innerHeight * .88 });
  const begin = (y: number) => { drag.current = { y, h: section.current?.getBoundingClientRect().height ?? 0, t: Date.now(), moved: false, lastY: y, lastT: Date.now() }; };
  const move = (y: number) => {
    const d = drag.current; if (!d) return false;
    const dy = y - d.y;
    if (!d.moved && Math.abs(dy) < 5) return false;
    d.moved = true;
    const b = bounds();
    setDragH(Math.max(b.min, Math.min(b.max, d.h - dy)));
    d.lastT = Date.now(); d.lastY = y;
    return true;
  };
  const end = (y: number, tapToggles: boolean) => {
    const d = drag.current; drag.current = null;
    if (!d) return;
    if (!d.moved) { setDragH(null); if (tapToggles) onOpenChange(!open); return; }
    const off = y - d.y, v = off / Math.max(1, Date.now() - d.t);   // px/ms, > 0 = vers le bas
    /* Même seuil que les autres feuilles (useSheetDismiss) : 120 px ou un geste vif suffisent. */
    const next = openRef.current ? !(off > 120 || v > .5) : (off < -120 || v < -.5);
    setDragH(null);
    onOpenChange(next);
  };

  // Feuille tirée : la page derrière ne défile plus.
  useEffect(() => {
    if (!open) return;
    const unlock = lockBodyScroll();
    requestAnimationFrame(() => scroller.current?.scrollTo({ top: 0 }));
    // Échap replie, sauf si une fiche est ouverte par-dessus (elle gère son propre retour).
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape" && !document.querySelector('[aria-modal="true"]')) onOpenChange(false); };
    window.addEventListener("keydown", onKey);
    return () => { unlock(); window.removeEventListener("keydown", onKey); };
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  /* Comme la feuille de Today (30/11, Gildas) : arrivé en bas de la page, continuer à descendre ouvre la feuille ;
     feuille ouverte et contenu en haut, remonter la referme. Molette et doigt, avec un petit seuil. */
  const openRef = useRef(open); openRef.current = open;
  const changeRef = useRef(onOpenChange); changeRef.current = onOpenChange;
  useEffect(() => {
    const atPageEnd = () => window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2;
    const atSheetTop = () => (scroller.current?.scrollTop ?? 0) <= 0;
    const modal = () => !!document.querySelector('[aria-modal="true"]');
    let acc = 0, accT = 0, y0: number | null = null, touching = false;
    const push = (dy: number) => {
      if (modal()) { acc = 0; return; }
      if (!openRef.current && dy > 0 && atPageEnd()) { acc += dy; if (acc > 60) { acc = 0; changeRef.current(true); } return; }
      if (openRef.current && dy < 0 && atSheetTop() && !touching) { acc += dy; if (acc < -60) { acc = 0; changeRef.current(false); } return; }
      acc = 0;
    };
    const onWheel = (e: WheelEvent) => { window.clearTimeout(accT); accT = window.setTimeout(() => { acc = 0; }, 220); push(e.deltaY); };
    const onStart = (e: TouchEvent) => { y0 = e.touches[0]?.clientY ?? null; acc = 0; touching = true; };
    const onMove = (e: TouchEvent) => { const y = e.touches[0]?.clientY; if (y0 === null || y === undefined) return; push(y0 - y); y0 = y; };
    const onEnd = () => { y0 = null; acc = 0; touching = false; };
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onStart, { passive: true });
    window.addEventListener("touchmove", onMove, { passive: true });
    window.addEventListener("touchend", onEnd);
    return () => {
      window.clearTimeout(accT);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onStart);
      window.removeEventListener("touchmove", onMove);
      window.removeEventListener("touchend", onEnd);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Poignée : tap = bascule ; glisser = la feuille suit le doigt.
  const handle = {
    onPointerDown: (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); begin(e.clientY); },
    onPointerMove: (e: React.PointerEvent) => { move(e.clientY); },
    onPointerUp: (e: React.PointerEvent) => { end(e.clientY, true); },
    onPointerCancel: (e: React.PointerEvent) => { end(e.clientY, false); },
  };
  /* Contenu tiré vers le bas depuis son haut (feuille ouverte) : la feuille suit le doigt et se replie. */
  useEffect(() => {
    const el = scroller.current; if (!el) return;
    /* 09/12 (Gildas : « elle se replie pas exactement comme les autres ») : même règle que useSheetDismiss, la feuille
       ne suit le doigt que si le contenu était déjà en haut au début du geste, et part d'où est le doigt (avant,
       un défilement qui atteignait le haut en cours de geste faisait sauter la feuille de toute la distance). */
    let y0: number | null = null, active = false, topAtStart = false;
    const onStart = (e: TouchEvent) => { y0 = e.touches[0]?.clientY ?? null; active = false; topAtStart = el.scrollTop <= 0; };
    const onMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY; if (y0 === null || y === undefined || !openRef.current) return;
      if (!active) {
        if (!topAtStart || el.scrollTop > 0) { topAtStart = false; return; }
        if (y - y0 < 6) return;
        active = true; begin(y);
      }
      e.preventDefault();
      move(y);
    };
    const onEnd = (e: TouchEvent) => { if (active) end(e.changedTouches[0]?.clientY ?? y0 ?? 0, false); y0 = null; active = false; };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => { el.removeEventListener("touchstart", onStart); el.removeEventListener("touchmove", onMove); el.removeEventListener("touchend", onEnd); el.removeEventListener("touchcancel", onEnd); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div aria-hidden onClick={() => onOpenChange(false)} style={{
        position: "fixed", inset: 0, zIndex: open ? 2147483040 : 2147482980, background: SHEET_BACKDROP,
        opacity: open ? 1 : 0, pointerEvents: open ? "auto" : "none", transition: "opacity .3s ease",
      }} />
      <div ref={probe} aria-hidden style={{ position: "fixed", left: -9999, top: 0, width: 1, height: collapsedH, visibility: "hidden", pointerEvents: "none" }} />
      <section ref={section} aria-label={label} style={{
        position: "fixed", left: 0, right: 0, bottom: 0, marginLeft: "auto", marginRight: "auto",
        width: narrow ? "min(560px, 100vw)" : sheetWidth(isMd, isLg), maxWidth: "100vw",
        /* Ouverte, elle passe sur la barre d'onglets (15/12, Gildas) ; repliée, elle reste dessous. */
        zIndex: open ? 2147483050 : 2147482990,
        height: dragH !== null ? dragH : open ? SHEET_OPEN_H : collapsedH, transition: dragH !== null ? "none" : "height .35s cubic-bezier(.32,.72,0,1)",
        borderRadius: SHEET_RADIUS, background: surface ?? (light ? "#fff" : CLR.ink), color: light ? CLR.ink : "#fff",
        boxShadow: SHEET_SHADOW, display: "flex", flexDirection: "column", overflow: "hidden",
      }}>
        <div {...handle} role="button" tabIndex={0} aria-expanded={open}
          onKeyDown={e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onOpenChange(!open); } }}
          style={{ flexShrink: 0, padding: open ? "8px 16px 10px" : "8px 16px 0", borderBottom: open ? `1px solid ${light ? "rgba(0,0,0,.07)" : "rgba(255,255,255,.08)"}` : "1px solid transparent", cursor: "pointer", touchAction: "none", userSelect: "none" }}>
          <span aria-hidden style={{ display: "block", width: 42, height: 5, borderRadius: RADIUS.pill, background: light ? "rgba(0,0,0,.18)" : "rgba(255,255,255,.25)", margin: "2px auto 12px" }} />
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
            <b style={{ fontSize: FS.lg, fontWeight: FW.black }}>{title}</b>
            <span style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <small style={{ fontSize: FS.sm, color: light ? CLR.muted : "rgba(255,255,255,.6)", whiteSpace: "nowrap" }}>{open || !more ? sub : <>{sub} ▲ · {more}</>}</small>
              {/* Feuille tirée : un retour visible (29/11, « il manque des retours »), en plus du tap sur l'en-tête et d'Échap. */}
              {open && (
                <SheetClose onClose={() => onOpenChange(false)} dark={!light} floating={false} label="Replier" />
              )}
            </span>
          </div>
        </div>
        <div ref={scroller} style={{ flex: 1, minHeight: 0, overflowY: open ? "auto" : "hidden", overflowX: "hidden", overscrollBehavior: "contain", scrollbarWidth: "none", padding: `10px 16px ${NAV_CLEAR}` }}>
          {children}
        </div>
      </section>
    </>
  );
}
