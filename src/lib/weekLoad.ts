import { chargeColor } from "@/lib/ringColors";
import { CLR } from "@/lib/theme";

/* Charge d'une semaine (07/12/2026, Gildas) : la SOMME des difficultés prévues de ses séances, plus la moyenne.
   Une semaine de 2 séances dures n'est plus plus haute qu'une semaine de 5 séances moyennes, et une semaine
   d'allègement avec moins de séances redescend vraiment. Séance sans difficulté = 5, comme avant. Pas de durée :
   elle manque souvent, c'est une approximation qui garde le bon profil. Partagé par toutes les barres par
   semaine (aperçu de la feuille, bandeau d'un programme, cartes, /p/, éditeur). */

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

export function sessionsLoad(sessions: { target_difficulty?: number | null }[]): number {
  return sessions.reduce((sum, s) => sum + (typeof s.target_difficulty === "number" && s.target_difficulty > 0 ? s.target_difficulty : 5), 0);
}

export function templateWeekLoad(week: unknown): number {
  const w = (week ?? {}) as Record<string, { target_difficulty?: number | null }[] | undefined>;
  return sessionsLoad(DAYS.flatMap(d => (Array.isArray(w[d]) ? w[d]! : [])));
}

/** Couleur d'une barre : orange de charge, relatif à la semaine la plus chargée (la hauteur porte l'info). */
export function weekLoadColor(load: number, max: number): string {
  if (!load) return CLR.line;
  return chargeColor(Math.max(0.15, Math.min(1, load / Math.max(max, 1))));
}
