import { RADIUS } from "@/lib/theme";
/* Squelette de la courbe du Programme : depuis le 04/12/2026, 7 barres pâles dans leur zone (la vraie courbe est
   en barres), à la hauteur exacte du dessin (grille desktop : 101 px ; bande mobile : 82 px, numéros des jours compris) pour
   que rien ne bouge quand elle arrive. Sans hook : utilisable dans les loading.tsx (rendu serveur). */
const BARS = [.62, .14, .48, .7, .14, .55, .4];

export default function CurveSkeleton({ variant = "grid", height }: { variant?: "grid" | "band"; height?: number }) {
  const h = height ?? (variant === "grid" ? 101 : 82);
  const desk = variant === "grid", plot = desk ? h - 21 : h - 24;
  return (
    <div aria-hidden data-zoom="week" style={{ position: "relative", width: "100%", height: h }}>
      <div data-zoom-days style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: desk ? 12 : 0, padding: desk ? 0 : "0 15px", height: plot, alignItems: "end" }}>
        {BARS.map((v, i) => (
          <div key={i} style={{ position: "relative", height: "100%", display: "flex", alignItems: "flex-end", justifyContent: "center" }}>
            <span style={{ position: "absolute", bottom: `${Math.max(0, v * 100 - 22)}%`, height: "30%", width: desk ? "min(52%, 68px)" : "62%", borderRadius: desk ? RADIUS.control : RADIUS.chip, background: "rgba(95,174,126,.13)" }} />
            <span className="tpc-skel-pulse" style={{ width: desk ? "min(38%, 54px)" : "40%", maxWidth: desk ? 54 : 22, height: `${v * 100}%`, borderRadius: desk ? "10px 10px 0 0" : "6px 6px 0 0", background: "rgba(255,255,255,.10)" }} />
          </div>
        ))}
      </div>
      <style>{".tpc-skel-pulse{animation:tpcSkelPulse 1.4s ease-in-out infinite}@keyframes tpcSkelPulse{0%,100%{opacity:.6}50%{opacity:1}}@media (prefers-reduced-motion:reduce){.tpc-skel-pulse{animation:none}}"}</style>
    </div>
  );
}
