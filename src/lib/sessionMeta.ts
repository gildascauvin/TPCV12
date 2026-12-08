/* Séance épurée (08/12/2026) : plus de couleur ni de mot d'état sur les séances (l'anneau et les barres
   portent déjà la décision). Seul le résultat d'une séance faite reste sous le titre. */
import { difficultyWord } from "@/lib/loadRule";

/** « 55 min · Dure » pour une séance faite, null sinon. */
export function doneMeta(s: { done: boolean; duration: number | null; rpe: number | null }): string | null {
  if (!s.done || !(s.duration || s.rpe)) return null;
  return [s.duration ? `${s.duration} min` : null, s.rpe ? difficultyWord(s.rpe) : null].filter(Boolean).join(" · ");
}
