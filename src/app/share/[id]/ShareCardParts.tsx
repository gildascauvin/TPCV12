import { wellnessColor } from "@/lib/wellness";
import { CLR, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

/* Pièces visuelles vraiment partagées entre la vraie carte de partage (ShareView.tsx, rendu
   navigateur) et l'image OG (opengraph-image.tsx, rendu satori) — extraites ici pour être
   importées telles quelles des deux côtés, single source de vérité. Objectif : arrêter le drift
   constaté deux fois de suite (v3 : rotation du ring oubliée sur l'image OG ; v4 : contenu de la
   carte wellness incomplet) — désormais, toute évolution de ces pièces (couleurs, rayon, style de
   pastille) s'applique automatiquement aux deux rendus, pas seulement à un des deux si on oublie
   l'autre fichier.

   Seules les pièces suffisamment simples pour ça sont ici : pas de hooks, pas d'API navigateur, CSS
   satori-compatible (`<span>` remplacé par `<div display:flex>` — visuellement identique dans un
   vrai navigateur puisque les items flex sont de toute façon "blockifiés" par le CSS, mais requis
   explicitement par satori). Les charts interactifs (ZoneSparkline/SparkLineClient/ZoneBadge —
   hooks, tooltips, décimation) ne peuvent structurellement pas tourner dans satori et restent
   hand-portés séparément dans opengraph-image.tsx (voir son commentaire d'en-tête pour le détail de
   ce compromis assumé). `DiffGauge` (src/components/calendar/DiffGauge.tsx) est déjà assez simple
   pour être importé directement des deux côtés sans extraction ici.

   `fontSize`/`padding`/`rowPadding` sont paramétrables (avec les valeurs réelles de ShareView.tsx en
   défaut, donc aucun changement pour l'app) : l'image OG vise un canvas 1200×630 généralement
   affiché en miniature réduite dans une conversation, alors que la vraie carte vit dans une colonne
   ~460px CSS sur un écran de téléphone — même structure/couleurs, tailles adaptées au contexte
   d'affichage plutôt qu'un seul jeu de valeurs qui serait soit illisible en miniature, soit
   disproportionné dans l'app. */

export interface ShareBehavior { emoji: string; label: string; positive: boolean }

export function ShareRing({ score, size = 84 }: { score: number | null; size?: number }) {
  const r = Math.round(size * 0.42);
  const circ = +(2 * Math.PI * r).toFixed(1);
  const pct = score !== null ? Math.max(0, Math.min(100, score)) : 0;
  const offset = +(circ * (1 - pct / 100)).toFixed(1);
  const color = wellnessColor(score);
  return (
    <div style={{ position: "relative", flexShrink: 0, width: size, height: size, borderRadius: "50%", background: `linear-gradient(145deg,${CLR.ink},${CLR.slate})`, display: "flex" }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ transform: "rotate(-90deg)", display: "flex" }}>
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="rgba(255,255,255,0.08)" strokeWidth={Math.round(size * 0.08)} />
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={color} strokeWidth={Math.round(size * 0.08)} strokeDasharray={circ} strokeDashoffset={offset} strokeLinecap="round" />
      </svg>
      <div style={{ position: "absolute", top: 0, left: 0, width: size, height: size, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
        <div style={{ display: "flex", fontSize: Math.round(size * 0.3), fontWeight: FW.black, letterSpacing: LS.tighter, color }}>{score ?? "—"}</div>
        <div style={{ display: "flex", fontSize: Math.round(size * 0.1), fontWeight: FW.black, letterSpacing: LS.capsWide, color: "rgba(255,255,255,.55)", marginTop: 2, fontFamily: FONT.mono, textTransform: "uppercase" }}>récup.</div>
      </div>
    </div>
  );
}

export function ShareChip({ b, fontSize = 12, padding = "4px 10px" }: { b: ShareBehavior; fontSize?: number; padding?: string }) {
  return (
    <div style={{ display: "flex", fontSize, fontWeight: FW.bold, padding, borderRadius: RADIUS.pill, background: b.positive ? alpha(CLR.success, 0.18) : alpha(CLR.accent, 0.22), color: b.positive ? CLR.successPale : "#ffd2bf" }}>
      {b.emoji} {b.label}
    </div>
  );
}

export function ShareExerciseList({ exercises, max, fontSize = 13.5, rowPadding = "10px 12px", renderLine }: {
  exercises: string[]; max?: number; fontSize?: number; rowPadding?: string;
  /* Page /share (navigateur) : rendu enrichi commun à l'app (ExerciseLineView). Absent pour l'image
     OpenGraph (satori ne sait rendre que du flex/texte simple), qui garde la ligne brute. */
  renderLine?: (line: string, index: number) => React.ReactNode;
}) {
  const shown = max ? exercises.slice(0, max) : exercises;
  const more = exercises.length - shown.length;
  if (!shown.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", border: "1px solid rgba(0,0,0,.07)", borderRadius: RADIUS.block, overflow: "hidden" }}>
      {shown.map((ex, i) => (
        <div key={i} style={{ display: "flex", padding: rowPadding, borderTop: i > 0 ? "1px solid rgba(0,0,0,.06)" : "none", fontSize, lineHeight: 1.45, color: CLR.slate, fontWeight: FW.semibold, whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
          {renderLine ? <div style={{ flex: 1, minWidth: 0 }}>{renderLine(ex, i)}</div> : ex}
        </div>
      ))}
      {more > 0 && (
        <div style={{ display: "flex", padding: rowPadding, borderTop: "1px solid rgba(0,0,0,.06)", fontSize: Math.round(fontSize * 0.85), color: CLR.muted }}>+{more} autre{more > 1 ? "s" : ""}</div>
      )}
    </div>
  );
}
