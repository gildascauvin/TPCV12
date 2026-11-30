"use client";

import { useState, useEffect, useLayoutEffect } from "react";

/* useLayoutEffect côté client (s'exécute avant que le navigateur peigne — corrige la largeur
   par défaut de 390 avant tout affichage visible, élimine le saut de mise en page mobile→desktop
   au montage) / useEffect côté serveur (useLayoutEffect logue un warning en SSR, aucun effet
   là-bas de toute façon). */
const useIsomorphicLayoutEffect = typeof window !== "undefined" ? useLayoutEffect : useEffect;

export function useBreakpoint() {
  const [w, setW] = useState(390);
  useIsomorphicLayoutEffect(() => {
    setW(window.innerWidth);
    const handler = () => setW(window.innerWidth);
    window.addEventListener("resize", handler, { passive: true });
    return () => window.removeEventListener("resize", handler);
  }, []);
  return { isMd: w >= 640, isLg: w >= 1024, w };
}

/** Feuilles du bas (P4, 29/11) : même largeur que la carte de séance de /today (contenu de la page,
 *  marges comprises), sur mobile comme sur desktop. Hauteur tirée commune : SHEET_OPEN_H. */
export function sheetWidth(isMd: boolean, isLg: boolean): number | string {
  return isLg ? 936 : isMd ? 672 : "100vw";  // téléphone : pleine largeur, comme la feuille de Today (30/11)
}
export const SHEET_OPEN_H = "88dvh";
