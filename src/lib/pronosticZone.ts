/* Zone de l'anneau de demain (16/12/2026, POC « Récupération × trajectoire » écran 10) : même moteur que le matin
   (computeAutoregSuggestion), appliqué au score de récup pronostiqué ce soir. Partagé par l'Accueil et la carte coach. */
import { applyAutoregDifficulty, computeAutoregSuggestion, zoneRange } from "@/lib/autoregulation";
import { computeWellnessBaselineAt } from "@/lib/wellnessBaseline";
import type { Forecast } from "@/lib/forecast";
import { recupLevel, recupTipForSeance, type RecupLevel } from "@/lib/recupRing";
import type { WellnessDaily } from "@/types";

export type PronosticZone = { planned: number; low: number; high: number; over: boolean; under: boolean; tip: number; level: RecupLevel | null };

/* Récup pronostiquée demain matin, sur la jauge (jour sans séance prévue, soir de la séance). */
export function pronosticLevel(tonight: Forecast, history: WellnessDaily[], tomorrowIso: string, shift = 0): RecupLevel | null {
  const synth = { date: tomorrowIso, score: tonight.predicted, base_score: tonight.predicted } as WellnessDaily;
  const base = computeWellnessBaselineAt(history.filter(w => w.date < tomorrowIso), synth);
  return recupLevel(tonight.predicted, base, 0, shift);
}

export function pronosticZone(tonight: Forecast, planned: number, history: WellnessDaily[], tomorrowIso: string, shift = 0, shiftHigh = 0, form: number | null = null): PronosticZone {
  const synth = { date: tomorrowIso, score: tonight.predicted, base_score: tonight.predicted } as WellnessDaily;
  const base = computeWellnessBaselineAt(history.filter(w => w.date < tomorrowIso), synth);
  const sug = computeAutoregSuggestion(tonight.predicted, planned, base, 0, shift, shiftHigh, form);
  const z = sug && sug.kind !== "norm_hard" ? zoneRange(applyAutoregDifficulty(planned, sug.reco), sug.dir) : zoneRange(planned, "low");
  const tip = recupTipForSeance(planned, sug && sug.kind !== "norm_hard" ? sug : null);
  return { planned, low: z.zoneLow, high: z.zoneHigh, over: planned > z.zoneHigh, under: planned < z.zoneLow, tip, level: recupLevel(tonight.predicted, base, 0, 0, form) };
}

export const pronosticTitle = (z: PronosticZone, he = false) =>
  z.over ? `Trop lourde pour ${he ? "sa" : "ta"} récup` : z.under ? (he ? "Il pourra pousser" : "Tu pourras pousser") : `Dans ${he ? "sa" : "ta"} zone`;

export const pronosticText = (z: PronosticZone, he = false) =>
  `${z.over ? (he ? "Qu'il récupère d'ici là, ou allège-la. " : "Récupère d'ici là, ou allège-la. ") : ""}Zone pronostiquée d'après ${he ? "sa" : "ta"} journée et ${he ? "ses" : "tes"} comportements. ${he ? "Son" : "Ton"} point forme de demain la confirme.`;
