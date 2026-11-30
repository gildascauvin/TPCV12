"use client";

import { useEffect, useRef, useState } from "react";

/* Feuille modale qu'on ferme en la glissant vers le bas (30/11/2026, Gildas : « le même comportement que Today ») :
   la feuille suit le doigt depuis la poignée, ou depuis le contenu quand il est en haut ; au relâcher, elle se ferme
   si on l'a assez descendue (ou vite), sinon elle revient. Un simple tap sur la poignée ferme aussi.
   Retour : `style` à poser sur la feuille, `handle` sur la poignée, `contentRef` sur la zone qui défile. */
export function useSheetDismiss(onClose: () => void, active = true) {
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const contentRef = useRef<HTMLDivElement>(null);
  const d = useRef<{ y: number; t: number; moved: boolean } | null>(null);
  const closeRef = useRef(onClose); closeRef.current = onClose;

  const begin = (y: number) => { d.current = { y, t: Date.now(), moved: false }; };
  const move = (y: number) => {
    const s = d.current; if (!s) return;
    const off = Math.max(0, y - s.y);
    if (!s.moved && off < 5) return;
    s.moved = true; setDragging(true); setDy(off);
  };
  const end = (y: number, tapCloses: boolean) => {
    const s = d.current; d.current = null; setDragging(false);
    if (!s) return;
    if (!s.moved) { if (tapCloses) closeRef.current(); return; }
    const off = Math.max(0, y - s.y), v = off / Math.max(1, Date.now() - s.t);
    if (off > 120 || v > .5) closeRef.current(); else setDy(0);
  };

  useEffect(() => { if (!active) setDy(0); }, [active]);
  useEffect(() => {
    const el = contentRef.current; if (!el || !active) return;
    let y0: number | null = null, on = false;
    const onStart = (e: TouchEvent) => { y0 = e.touches[0]?.clientY ?? null; on = false; };
    const onMove = (e: TouchEvent) => {
      const y = e.touches[0]?.clientY; if (y0 === null || y === undefined) return;
      if (!on) { if (el.scrollTop > 0 || y - y0 < 6) return; on = true; begin(y0); }
      e.preventDefault(); move(y);
    };
    const onEnd = (e: TouchEvent) => { if (on) end(e.changedTouches[0]?.clientY ?? y0 ?? 0, false); y0 = null; on = false; };
    el.addEventListener("touchstart", onStart, { passive: true });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnd);
    el.addEventListener("touchcancel", onEnd);
    return () => { el.removeEventListener("touchstart", onStart); el.removeEventListener("touchmove", onMove); el.removeEventListener("touchend", onEnd); el.removeEventListener("touchcancel", onEnd); };
  }, [active]); // eslint-disable-line react-hooks/exhaustive-deps

  const handle = {
    onPointerDown: (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); begin(e.clientY); },
    onPointerMove: (e: React.PointerEvent) => move(e.clientY),
    onPointerUp: (e: React.PointerEvent) => end(e.clientY, true),
    onPointerCancel: (e: React.PointerEvent) => end(e.clientY, false),
    style: { touchAction: "none" as const, cursor: "grab" },
  };
  const style: React.CSSProperties = { transform: dy ? `translateY(${dy}px)` : undefined, transition: dragging ? "none" : "transform .25s cubic-bezier(.32,.72,0,1)" };
  return { style, handle, contentRef };
}
