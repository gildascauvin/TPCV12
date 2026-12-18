/* Zone de l'anneau de demain (16/12/2026, POC « Récupération × trajectoire » écran 10) : même moteur que le matin
   (computeAutoregSuggestion), appliqué au score de récup pronostiqué ce soir. Partagé par l'Accueil et la carte coach. */
import { applyAutoregDifficulty, computeAutoregSuggestion, zoneRange } from "@/lib/autoregulation";
import { computeWellnessBaselineAt } from "@/lib/wellnessBaseline";
import type { Forecast } from "@/lib/forecast";
import { recupLevel, recupTipForSeance, seanceRel, seanceZoneFor, type RecupLevel, type ZonePersonal } from "@/lib/recupRing";
import type { WellnessDaily } from "@/types";

export type PronosticZone = { planned: number; low: number; high: number; over: boolean; under: boolean; tip: number; level: RecupLevel | null };

/* Récup pronostiquée demain matin, sur la jauge (jour sans séance prévue, soir de la séance). */
export function pronosticLevel(tonight: Forecast, history: WellnessDaily[], tomorrowIso: string, shift = 0): RecupLevel | null {
  const synth = { date: tomorrowIso, score: tonight.predicted, base_score: tonight.predicted } as WellnessDaily;
  const base = computeWellnessBaselineAt(history.filter(w => w.date < tomorrowIso), synth);
  return recupLevel(tonight.predicted, base, 0, shift);
}

/* 18/12/2026 : titre et texte lus sur l'anneau dessiné (récup pronostiquée face à la zone de la séance, tes réglages
   compris), la même règle que le moteur ; avant, un allègement « norm_hard » s'affichait « Dans ta zone ». */
export function pronosticZone(tonight: Forecast, planned: number, history: WellnessDaily[], tomorrowIso: string, personal: ZonePersonal = null, form: number | null = null): PronosticZone {
  const synth = { date: tomorrowIso, score: tonight.predicted, base_score: tonight.predicted } as WellnessDaily;
  const base = computeWellnessBaselineAt(history.filter(w => w.date < tomorrowIso), synth);
  const sug = computeAutoregSuggestion(tonight.predicted, planned, base, personal?.penalty ?? 0, personal?.shift ?? 0, personal?.shiftHigh ?? 0, form, personal?.habitual ?? null);
  const z = sug ? zoneRange(applyAutoregDifficulty(planned, sug.reco), sug.dir) : zoneRange(planned, "low");
  const tip = recupTipForSeance(planned, sug);
  const level = recupLevel(tonight.predicted, base, 0, 0, form);
  const sz = seanceZoneFor(Math.round(planned), personal);
  const rel = level ? seanceRel(level.value, sz.low, sz.high) : "in";
  return { planned, low: z.zoneLow, high: z.zoneHigh, over: rel === "over", under: rel === "under", tip, level };
}

export const pronosticTitle = (z: PronosticZone, he = false) =>
  z.over ? `Trop lourde pour ${he ? "sa" : "ta"} récup` : z.under ? (he ? "Il pourra pousser" : "Tu pourras pousser") : `Dans ${he ? "sa" : "ta"} zone`;

export const pronosticText = (z: PronosticZone, he = false) =>
  `${z.over ? (he ? "Qu'il récupère d'ici là, ou allège-la. " : "Récupère d'ici là, ou allège-la. ") : ""}Zone pronostiquée d'après ${he ? "sa" : "ta"} journée et ${he ? "ses" : "tes"} comportements. ${he ? "Son" : "Ton"} point forme de demain la confirme.`;
