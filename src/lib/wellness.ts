import type { WellnessDaily } from "@/types";
import { describeDrivingDimension, type WellnessBaselineResult } from "@/lib/wellnessBaseline";
import { effectiveSleep, rhrComponent, hrvComponent, type DeviceInputs } from "@/lib/deviceWellness";
import { CLR } from "@/lib/theme";

/* 13/12 : la question « Heure du coucher » a quitté le point forme. La colonne wellness_daily.bedtime
   reste le marqueur « point forme complet » (null = ligne de base onboarding) : les nouveaux points forme
   y écrivent cette valeur. Les anciennes plages (before22…after01) restent lues par les bilans. */
export const BEDTIME_NONE = "na";

export const POSITIVE_BEHAVIOR_KEYS = new Set([
  "stretching", "cold_shower", "reading", "meditation", "hydration", "walk",
]);

/* Données montre (voir deviceWellness.ts) : sommeil mesuré combiné au déclaré, FC au repos en 5e composante. */
export type { DeviceInputs } from "@/lib/deviceWellness";

export function computeWellnessScore(
  sleep: number,
  stress: number,
  recovery: number,
  motivation: number,
  behaviors: string[],
  device?: DeviceInputs | null,
): { base_score: number; score: number } {
  const parts = [effectiveSleep(sleep, device), 10 - stress, recovery, motivation];
  const rhr = rhrComponent(device);
  if (rhr != null) parts.push(rhr);
  const hrv = hrvComponent(device);
  if (hrv != null) parts.push(hrv);
  const base_score = Math.round((parts.reduce((a, b) => a + b, 0) / (parts.length * 10)) * 100);
  const negatives = behaviors.filter(b => !POSITIVE_BEHAVIOR_KEYS.has(b));
  const positives = behaviors.filter(b => POSITIVE_BEHAVIOR_KEYS.has(b));
  const penalty = Math.min(negatives.length * 3, 15);
  const bonus = Math.min(positives.length * 2, 10);
  const score = Math.max(0, Math.min(100, base_score - penalty + bonus));
  return { base_score, score };
}

/* 17/12 : les mots de l'anneau (En forme / Frais / Fatigué). Score absolu (sans historique) posé sur 0-100 comme
   l'anneau : bande neutre 60-80 → 42-58. */
export function zoneLabel(score: number | null): string {
  if (score === null) return "Non renseigné";
  const x = 42 + (score - 60) * 0.8;
  return x >= 58 ? "En forme" : x >= 42 ? "Frais" : "Fatigué";
}

/* Rampe séquentielle bleue pour toute couleur wellness dérivée d'un score (rings, tendances) —
   source unique, voir la doc complète dans SparkLineClient.tsx (skill dataviz : magnitude
   continue 0-100 = job "Sequential", pas "Status" rouge/orange/vert). Ancrage choisi par Gildas
   après test visuel (inverse de la 1ère version, elle-même déjà un choix délibéré vs la convention
   par défaut) : le foncé = en forme (score haut), le clair = fatigué (score bas) — sur les deux
   types de fond (cartes sombres ET la carte claire de CoachSessionModal), le foncé reste la couleur
   "prononcée"/qui ressort, le clair la couleur "discrète". Valeurs reprises telles quelles de la
   rampe séquentielle bleue documentée du skill dataviz (jamais de hex inventé à l'œil) ; le step le
   plus foncé (#184f95) reste calibré ≥2:1 sur fond sombre (voir palette.md du skill). */
const WELLNESS_RAMP: { stop: number; hex: string }[] = [
  { stop: 0,    hex: "#cde2fb" },
  { stop: 0.25, hex: "#b7d3f6" },
  { stop: 0.5,  hex: CLR.info },
  { stop: 0.75, hex: "#2a78d6" },
  { stop: 1,    hex: "#184f95" },
];
function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function rgbToHex([r, g, b]: [number, number, number]): string {
  return "#" + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, "0")).join("");
}
export function wellnessColor(score: number | null): string {
  if (score === null) return CLR.muted;
  const t = Math.max(0, Math.min(1, score / 100));
  let lo = WELLNESS_RAMP[0], hi = WELLNESS_RAMP[WELLNESS_RAMP.length - 1];
  for (let i = 0; i < WELLNESS_RAMP.length - 1; i++) {
    if (t >= WELLNESS_RAMP[i].stop && t <= WELLNESS_RAMP[i + 1].stop) { lo = WELLNESS_RAMP[i]; hi = WELLNESS_RAMP[i + 1]; break; }
  }
  const localT = (t - lo.stop) / (hi.stop - lo.stop || 1);
  const [r1, g1, b1] = hexToRgb(lo.hex);
  const [r2, g2, b2] = hexToRgb(hi.hex);
  return rgbToHex([r1 + (r2 - r1) * localT, g1 + (g2 - g1) * localT, b1 + (b2 - b1) * localT]);
}
export { WELLNESS_RAMP };

// Exporté (2026-09) — repli non-personnalisé de personalizedBehaviorTip() (conseilsData.ts, carte
// décision /today+Coach Control) quand computeBehaviorCorrelations() n'a pas encore assez
// d'occurrences pour ce comportement précis (≥2 des 2 côtés).
export const NEGATIVE_BEHAVIOR_TIPS: Record<string, { label: string; tip: string }> = {
  alcohol:       { label: "Alcool hier soir",     tip: "hydrate-toi bien, évite d'en reprendre ce soir" },
  late_sleep:    { label: "Couché tard hier",     tip: "vise un coucher avant 23h ce soir" },
  tobacco:       { label: "Tabac hier",           tip: "espace les prochaines prises, ça pèse sur ta récup" },
  screen_late:   { label: "Écrans tard hier",     tip: "coupe les écrans 30 min avant de dormir ce soir" },
  heavy_meal:    { label: "Repas lourd hier",     tip: "privilégie un dîner léger ce soir" },
  caffeine_late: { label: "Caféine tardive hier", tip: "évite la caféine après 14h aujourd'hui" },
  social_out:    { label: "Sortie tardive hier",  tip: "priorise un coucher tôt ce soir pour compenser" },
  travel:        { label: "Voyage hier",          tip: "hydrate-toi bien, les trajets fatiguent plus qu'il n'y paraît" },
};

/* `baseline` (optionnel) : dès que l'historique du sportif est suffisant, la dimension "faible"
   citée devient celle qui dévie le plus de SA norme perso (drivingDimension/describeDrivingDimension,
   src/lib/wellnessBaseline.ts) plutôt que le seuil absolu (sleep<5/stress>6/recovery<5/motivation<5)
   — même repli exact sinon (comportement inchangé). Les comportements négatifs (alcool, écrans
   tard...) restent prioritaires et absolus dans les deux cas — pas de notion de "norme perso" pour
   un comportement ponctuel. */
export function getRecoveryAdvice(
  wellness: Pick<WellnessDaily, "sleep" | "stress" | "recovery" | "motivation" | "behaviors"> | null,
  loadCls: "hard" | "moderate" | "easy" | "rest",
  baseline?: WellnessBaselineResult | null
): string {
  if (!wellness) return "Remplis ta récupération pour voir ton état de forme.";
  const { sleep, stress, recovery, motivation, behaviors } = wellness;

  const charge = loadCls === "hard" ? "charge très élevée en ce moment"
    : loadCls === "moderate" ? "charge élevée en ce moment"
    : "charge légère en ce moment";
  const isDemanding = loadCls === "hard";

  const negBehavior = behaviors.map(b => NEGATIVE_BEHAVIOR_TIPS[b]).find(Boolean);
  if (negBehavior) {
    return isDemanding
      ? `${negBehavior.label} — ${negBehavior.tip}. Avec une ${charge}, priorise le repos ce soir.`
      : `${negBehavior.label} — ${negBehavior.tip}.`;
  }

  if (baseline?.hasEnoughHistory) {
    const driving = describeDrivingDimension(baseline, "athlete");
    if (driving) return `${driving}, avec une ${charge} — hydratation et sommeil avant tout ce soir.`;
  } else {
    const signals = [
      { value: sleep, low: sleep < 5, label: "Sommeil court" },
      { value: 10 - stress, low: stress > 6, label: "Stress élevé" },
      { value: recovery, low: recovery < 5, label: "Récupération musculaire insuffisante" },
      { value: motivation, low: motivation < 5, label: "Motivation en berne" },
    ];
    const weakest = signals.filter(s => s.low).sort((a, b) => a.value - b.value)[0];
    if (weakest) return `${weakest.label}, avec une ${charge} — hydratation et sommeil avant tout ce soir.`;
  }

  if (isDemanding) return `Bons signaux, mais ${charge} — hydratation, protéines et sommeil pour bien récupérer.`;
  return `Bons signaux, ${charge} — routine simple : hydratation et sommeil réguliers.`;
}
