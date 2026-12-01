/* Squelette de la courbe du Programme (01/12/2026) : un ruban calme et 7 points, à la hauteur exacte de la
   vraie courbe (grille desktop : 119 px dont les traits vers les cartes ; bande mobile : 88 px), pour que rien
   ne bouge quand elle arrive. Sans hook : utilisable dans les loading.tsx (rendu serveur). */
const WAVE = "M0 46 C 10 40, 20 38, 30 44 S 50 58, 60 52 S 80 34, 90 40 S 100 46, 100 46";

export default function CurveSkeleton({ variant = "grid", height }: { variant?: "grid" | "band"; height?: number }) {
  const h = height ?? (variant === "grid" ? 119 : 88);
  return (
    <div aria-hidden style={{ position: "relative", width: "100%", height: h }}>
      <svg width="100%" height={variant === "grid" ? h - 13 : h - 28} viewBox="0 0 100 80" preserveAspectRatio="none" style={{ display: "block" }}>
        <path d={WAVE} fill="none" stroke="rgba(95,191,134,.18)" strokeWidth={16} vectorEffect="non-scaling-stroke" className="tpc-skel-pulse" />
        <path d={WAVE} fill="none" stroke="rgba(255,255,255,.2)" strokeWidth={2.5} strokeDasharray="1 7" strokeLinecap="round" vectorEffect="non-scaling-stroke" />
      </svg>
      <style>{".tpc-skel-pulse{animation:tpcSkelPulse 1.4s ease-in-out infinite}@keyframes tpcSkelPulse{0%,100%{opacity:.6}50%{opacity:1}}@media (prefers-reduced-motion:reduce){.tpc-skel-pulse{animation:none}}"}</style>
    </div>
  );
}
