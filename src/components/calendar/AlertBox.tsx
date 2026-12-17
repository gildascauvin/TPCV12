"use client";

import type { DayAlert } from "@/lib/alerts";
import PulseDot from "@/components/calendar/PulseDot";
import { DARK_CARD_BG, CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

/* Encart alerte "jour prioritaire" — extrait de DayColumn.tsx pour être réutilisé à l'identique
   dans les vues qui n'utilisent pas DayColumn (CoachPlanningClient.tsx).
   Statique (2026-09, retour de Gildas — les halos pulsants étaient "trop puissants autour des
   cards") : plus aucune animation de bordure/glow — c'était auparavant contrôlé par un prop
   `pulse`, retiré. Seul PulseDot reste comme signal de mouvement, posé ICI (sur l'AlertBox
   elle-même, jamais sur le contour de la grosse carte hôte) et INCONDITIONNEL (toujours affiché,
   la carte décision étant toujours visible et n'ayant plus d'état "calme" fréquent en pratique). */

/* Contexte-adaptatif, pas de palette universelle (cohérence sémantique — même mapping teinte→
   sévérité — plutôt que cohérence pixel-à-pixel entre un fond blanc et un fond déjà sombre).
   - "light" (utilisée sur Planning, carte "Aujourd'hui" blanche, aperçu programme onboarding) :
     palette pastel. Variant par défaut.
   - "darkColor" (utilisée sur Coach Control, /today, cartes déjà sombres) : sombre teinté par
     sévérité réelle (🚨 rouge / ⚠️ orange / 🚀 vert — voir suggestionSeverityColor() dans
     autoregulation.ts, seule source de cette palette). */
const LIGHT_PALETTE: Record<string, { bg: string; border: string; text: string }> = {
  [CLR.accent]: { bg: CLR.accentTint, border: alpha(CLR.accent, 0.14), text: CLR.accentDeep }, // alléger / récupération basse
  [CLR.danger]: { bg: CLR.dangerTint, border: alpha(CLR.danger, 0.16), text: CLR.danger }, // 🚨 alléger sévère (suggestionSeverityColor)
  [CLR.success]: { bg: CLR.successTint, border: "rgba(22,101,52,.14)", text: "#166534" }, // surcharge / fenêtre de performance
  [CLR.warn]: { bg: CLR.warnTint, border: "rgba(138,90,0,.14)", text: "#8a5a00" }, // récupération basse (palier modéré)
};
function lightColors(glow: string) {
  return LIGHT_PALETTE[glow] ?? { bg: CLR.surfaceAlt, border: "rgba(0,0,0,.06)", text: CLR.text2 };
}

const DARK_COLOR_PALETTE: Record<string, { bg: string; border: string }> = {
  [CLR.danger]: { bg: "linear-gradient(145deg,#3d0f0c,#521410)", border: alpha(CLR.danger, 0.5) }, // 🚨 critique
  [CLR.warn]: { bg: "linear-gradient(145deg,#2e1608,#42200c)", border: alpha(CLR.warn, 0.5) }, // ⚠️ modéré
  [CLR.accent]: { bg: "linear-gradient(145deg,#33140a,#4a1c0c)", border: alpha(CLR.accent, 0.5) }, // alléger générique (alerts.ts, hors autoregulation.ts)
  [CLR.success]: { bg: "linear-gradient(145deg,#0f2417,#163a22)", border: alpha(CLR.success, 0.5) }, // 🚀 surcharge
};
function darkColors(glow: string) {
  return DARK_COLOR_PALETTE[glow] ?? { bg: DARK_CARD_BG, border: "rgba(255,255,255,.2)" };
}

/* Titre en gras sur sa propre ligne — verbe si une suggestion réellement actionnable existe
   ("Alléger recommandé", voir decisionCard.ts/autoregHeadline(), 2026-09 2e itération), "Plan
   cohérent" sinon (jamais un verbe pour un état non-actionnable — c'est ce cas précis, pas
   "titre=verbe en général", qui posait problème à l'origine : "Récupérer" pour une tendance
   positive sonnait comme une consigne). Détail(s) en dessous, `alert.text` encode les lignes
   séparées par "\n" ; un texte sans "\n" (repli loadRule, pas de suggestion) reste affiché tel
   quel, une seule ligne.
   Les lignes de détail partagent la MÊME couleur/opacité (2026-09) : plus de distinction i>0,
   comportement identique quel que soit le nombre de lignes.
   Taille de police PAR variante, jamais une seule taille pour les deux, titres agrandis (2026-09) :
   - "light" (Planning, carte blanche) : titre 14/900, détail 11.
   - "darkColor"/"dark" (Coach Control, /today) : titre 15, détail 14 — même échelle que les
     insights Charge/Récup et la ligne Phase (2026-10-03). */
function AlertText({ text, size }: { text: string; size?: number }) {
  const lines = text.split("\n");
  const headline = lines[0];
  const rest = lines.slice(1);
  // Échelle unique des insights (2026-10-03) : titre 15, texte 14 sur fond sombre (carte de
  // décision, insights Charge/Récup, ligne Phase).
  const headlineSize = size ? 15 : 14;
  const detailSize = size ?? 11;
  return (
    <>
      <div style={{ fontFamily: FONT.mono, fontSize: headlineSize, fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.2, marginBottom: rest.length ? 5 : 0 }}>{headline}</div>
      {rest.map((line, i) => (
        <div key={i} style={{ fontSize: detailSize, fontWeight: size ? FW.semibold : FW.semibold, lineHeight: 1.45, marginTop: i > 0 ? 3 : 0 }}>{line}</div>
      ))}
    </>
  );
}

export default function AlertBox({ alert, actions, variant = "light", centered = false, lead, align = "center" }: { alert: DayAlert; actions?: React.ReactNode; variant?: "dark" | "light" | "darkColor" | "bare"; centered?: boolean; align?: "center" | "left";
  /* Planning (06/11) : l'anneau du jour à gauche, titre et détail à sa droite. */
  lead?: React.ReactNode }) {
  /* "bare" (2026-10-28, anneau en grand) : sans encart, posé sous l'anneau qui porte déjà le titre.
     La 1re ligne de `text` (le titre) n'est donc pas affichée, seulement le détail. */
  if (variant === "bare") {
    const rest = alert.text.split("\n").slice(1);
    return (
      <div style={{ margin: "0 0 12px", textAlign: align, color: "#fff" }}>
        {rest.length > 0 && (
          <div style={{ maxWidth: 560, margin: align === "left" ? 0 : "0 auto", textWrap: "pretty" } as React.CSSProperties}>
            {rest.map((line, i) => (
              <div key={i} style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, opacity: 0.85, marginTop: i > 0 ? 3 : 0 }}>{line.replace(/ ([:;!?])/g, "\u00a0$1")}</div>
            ))}
          </div>
        )}
        {actions && <div style={{ marginTop: rest.length ? 12 : 0 }} onClick={e => e.stopPropagation()}>{actions}</div>}
      </div>
    );
  }

  if (variant === "light") {
    const { bg, border, text } = lightColors(alert.glow);
    return (
      <div style={{
        position: "relative", overflow: "hidden", margin: "0 0 12px", padding: "11px 13px", borderRadius: RADIUS.block,
        background: bg, border: `1.5px solid ${border}`,
        fontSize: FS.xs, lineHeight: 1.45, color: text, fontWeight: FW.semibold,
      }}>
        <PulseDot color={alert.glow} top={11} right={11} size={7} />
        {lead ? (() => {
          const [head, ...rest] = alert.text.split("\n");
          return (
            <>
              <div style={{ display: "flex", alignItems: "center", gap: 10, paddingRight: 14 }}>
                {lead}
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontFamily: FONT.mono, fontSize: FS.md, fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.2, marginBottom: rest.length ? 5 : 0 }}>{head}</div>
                  {rest.map((line, i) => <div key={i} style={{ fontSize: FS.xs, fontWeight: FW.semibold, lineHeight: 1.45, marginTop: i > 0 ? 3 : 0 }}>{line}</div>)}
                </div>
              </div>
            </>
          );
        })() : <div style={{ paddingRight: 14 }}><AlertText text={alert.text} /></div>}
        {actions && <div style={{ marginTop: 10 }} onClick={e => e.stopPropagation()}>{actions}</div>}
      </div>
    );
  }

  if (variant === "darkColor") {
    const { bg, border } = darkColors(alert.glow);
    return (
      <div style={{
        position: "relative", overflow: "hidden", margin: "0 0 12px", padding: "12px 16px", borderRadius: RADIUS.block,
        // Sans bordure en mode `centered` (carte avec ligne Phase, 2026-09-29, demande de Gildas).
        background: bg, border: centered ? "none" : `1.5px solid ${border}`,
        fontSize: FS.base, lineHeight: 1.4, color: "#fff", fontWeight: FW.semibold,
        boxShadow: "0 10px 24px rgba(0,0,0,.28)",
        // `centered` (2026-09-29, carte avec ligne Phase) : tout le contenu centré, padding symétrique
        // pour que le point pulsant ne décentre pas le texte.
        textAlign: centered ? "center" : undefined,
      }}>
        <PulseDot color={alert.glow} />
        <div style={centered ? { paddingInline: 16 } : { paddingRight: 16 }}><AlertText text={alert.text} size={14} /></div>
        {actions && <div style={{ marginTop: 10 }} onClick={e => e.stopPropagation()}>{actions}</div>}
      </div>
    );
  }

  return (
    <div style={{
      position: "relative", overflow: "hidden", margin: "0 0 12px", padding: "12px 16px", borderRadius: RADIUS.block,
      background: DARK_CARD_BG, border: `1.5px solid ${alert.border}`,
      fontSize: FS.base, lineHeight: 1.4, color: "#fff", fontWeight: FW.semibold,
      boxShadow: "0 10px 24px rgba(0,0,0,.18)",
    }}>
      <PulseDot color={alert.glow} />
      <div style={{ paddingRight: 16 }}>{alert.text}</div>
      {actions && <div style={{ marginTop: 10 }} onClick={e => e.stopPropagation()}>{actions}</div>}
    </div>
  );
}
