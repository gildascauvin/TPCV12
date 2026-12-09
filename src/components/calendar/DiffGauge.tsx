import { CLR, RADIUS } from "@/lib/theme";
/* Jauge de difficulté d'une séance (barre). Couleurs d'origine gardées (06/11, Gildas : l'orange de charge
   ne se comprenait pas sur une barre) : facile vert, modérée orange, dure rouge. */
export default function DiffGauge({ value, height = 11 }: { value: number | null; height?: number }) {
  if (!value) return null;
  const cls = value >= 8 ? "hard" : value >= 5 ? "moderate" : "easy";
  const bg: Record<string, string> = {
    hard: `linear-gradient(90deg,${CLR.dangerPale},${CLR.accent})`,
    moderate: `linear-gradient(90deg,${CLR.warnPale},${CLR.warn})`,
    easy: `linear-gradient(90deg,${CLR.successPale},${CLR.success})`,
  };
  const w = Math.max(22, Math.min(100, Math.round(value * 10)));
  return (
    <div style={{ display: "flex", width: "100%", height, borderRadius: RADIUS.pill, background: CLR.line, overflow: "hidden" }}>
      <div style={{ display: "flex", height: "100%", borderRadius: RADIUS.pill, width: `${w}%`, background: bg[cls], transition: "width .22s ease" }} />
    </div>
  );
}
