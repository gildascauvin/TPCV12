"use client";

import { templateWeekLoad, weekLoadColor } from "@/lib/weekLoad";
import { useState } from "react";
import type { Program } from "@/types";
import { programSportEmoji } from "@/lib/sportCategories";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const DEFAULT_FREE_LABEL = "Séances libres";



interface Props {
  program?: Program | null;
  currentWeek?: number;
  onEdit?: () => void;
  onStop?: () => void;
  onReconduire?: () => void;
  /** Label personnalisé affiché à la place de "Aucun programme actif" — null/vide = repli sur DEFAULT_FREE_LABEL. */
  freeLabel?: string | null;
  /** Absent = label non éditable ici (lecture seule). */
  onEditFreeLabel?: (label: string) => void;
  /** Variante compacte une ligne — utilisée par-dessus chaque semaine en vue Mois. */
  compact?: boolean;
  /** Fond de page sombre derrière la bannière (2026-09-26, "je veux que les banner... soient sans
      bg et sans border bottom (comme ça ça prend le bg global)") — la bannière (non-compact
      uniquement, la variante compact reste inchangée) n'a plus jamais son propre fond/bordure,
      seuls les textes sans couleur explicite (nom de programme/label libre, "Séances libres
      disponibles"/focusLabel) ont besoin de savoir sur quel fond ils tombent pour rester lisibles.
      Défaut `false` = comportement inchangé (page claire, ex. /coach/planning). */
  dark?: boolean;
  /** Sportif uniquement (WeekClient.tsx) — absent côté coach (CoachPlanningClient.tsx). Un
      ReactNode (pas un simple callback) : c'est directement <ShareButton/>, qui gère son propre
      menu positionné sur son bouton — pas séparable en trigger+composant. Rendu seulement sur la
      vue non-compacte, à côté de "✏️ Modifier" (2026-09-13, voir CLAUDE.md). */
  inviteCoachAction?: React.ReactNode;
  /** Libellé du bouton Reconduire (défaut "Reconduire la semaine") — /today et Coach Control
      reconduisent la séance du jour, pas la semaine (2026-10-01). */
  reconduireLabel?: string;
  /** Sans programme ni séance à reconduire : bouton "Programmes →" à la place (2026-10-01). */
  onLibrary?: () => void;
  /** Sans marge horizontale : posé dans une carte qui a déjà son padding (/today, Coach Control). */
  flush?: boolean;
  /** Masque les barres de charge par semaine (bannière de la journée : /today, Coach Control). */
  hideBars?: boolean;
  /** Semaine 0 d'acclimatation (onboarding, 2026-10-05) : la semaine qui précède le départ. */
  acclimatation?: boolean;
}

export default function ProgramBanner({
  program, currentWeek, onEdit, onStop, onReconduire,
  freeLabel, onEditFreeLabel, compact = false, inviteCoachAction, dark = false, reconduireLabel = "Reconduire la semaine", onLibrary, flush = false, hideBars = false, acclimatation = false,
}: Props) {
  const [editingLabel, setEditingLabel] = useState(false);
  const [draftLabel, setDraftLabel] = useState("");
  const curWi = currentWeek ?? -1;
  const isActiveWeek = !!program && ((curWi >= 0 && curWi < program.weeks_count) || acclimatation);

  function startEditing() {
    if (!onEditFreeLabel) return;
    setDraftLabel(freeLabel ?? "");
    setEditingLabel(true);
  }
  function commitLabel() {
    setEditingLabel(false);
    onEditFreeLabel?.(draftLabel.trim());
  }

  if (!isActiveWeek) {
    const displayLabel = freeLabel && freeLabel.trim() ? freeLabel : DEFAULT_FREE_LABEL;

    if (compact) {
      return (
        <div style={{
          display: "flex", alignItems: "center", gap: 8,
          background: "#fff", border: "1px solid rgba(0,0,0,.08)", borderRadius: RADIUS.control,
          padding: "5px 8px",
        }}>
          {editingLabel ? (
            <input
              autoFocus value={draftLabel}
              onChange={e => setDraftLabel(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditingLabel(false); }}
              style={{ flex: 1, minWidth: 0, border: "none", outline: "none", fontSize: FS["2xs"], fontWeight: FW.bold, background: "transparent", color: CLR.ink, fontFamily: FONT.mono }}
            />
          ) : (
            <span
              onClick={startEditing}
              style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: FS["2xs"], fontWeight: FW.bold, color: CLR.ink, cursor: onEditFreeLabel ? "text" : "default", fontFamily: FONT.mono }}
            >
              {onEditFreeLabel && <span style={{ opacity: 0.45, marginRight: 3 }}>✏️</span>}
              {displayLabel}
            </span>
          )}
          {onReconduire && (
            <button
              onClick={onReconduire} title="Reconduire la semaine"
              style={{ flexShrink: 0, width: 20, height: 20, borderRadius: RADIUS.chip, border: "1px solid rgba(0,0,0,.12)", background: "#fff", cursor: "pointer", fontSize: FS.xs, display: "flex", alignItems: "center", justifyContent: "center", padding: 0 }}
            >
              ↻
            </button>
          )}
        </div>
      );
    }

    return (
      <div style={{
        padding: flush ? "4px 0 12px" : "11px 18px",
        // Toujours en ligne, même mobile (2026-09-01) — le CTA Reconduire doit rester à droite,
        // pas passer en dessous ; "Les séances libres restent disponibles" raccourci en
        // "Séances libres disponibles" pour laisser assez de place au titre à gauche.
        display: "flex", flexDirection: "row", alignItems: "center",
        justifyContent: "space-between", gap: 10,
      }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          {editingLabel ? (
            <input
              autoFocus value={draftLabel}
              onChange={e => setDraftLabel(e.target.value)}
              onBlur={commitLabel}
              onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") setEditingLabel(false); }}
              style={{
                fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.tight,
                border: dark ? "1px solid rgba(255,255,255,.25)" : "1px solid rgba(0,0,0,.15)",
                borderRadius: RADIUS.chip, padding: "3px 8px", outline: "none", width: "100%", maxWidth: 260, marginBottom: 2,
                fontFamily: FONT.mono, background: "transparent", color: dark ? "#fff" : CLR.ink,
              }}
            />
          ) : (
            <div
              onClick={startEditing}
              style={{ fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.tight, marginBottom: 2, display: "flex", alignItems: "center", gap: 5, cursor: onEditFreeLabel ? "text" : "default", minWidth: 0, fontFamily: FONT.mono, color: dark ? "#fff" : CLR.ink }}
            >
              <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{displayLabel}</span>
              {onEditFreeLabel && <span style={{ fontSize: FS.xs, opacity: 0.45, flexShrink: 0 }}>✏️</span>}
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexShrink: 0 }}>
          {onReconduire && (
            <button onClick={onReconduire} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 13px", borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.12)", cursor: "pointer", background: "#fff", color: CLR.text2, fontWeight: FW.bold, fontSize: FS.xs, whiteSpace: "nowrap" }}>
              {reconduireLabel}
              <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 12a9 9 0 1 1 2.6 6.36" />
                <path d="M3 21v-6h6" />
              </svg>
            </button>
          )}
          {!onReconduire && onLibrary && (
            <button onClick={onLibrary} style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 13px", borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.12)", cursor: "pointer", background: "#fff", color: CLR.text2, fontWeight: FW.bold, fontSize: FS.xs, whiteSpace: "nowrap" }}>
              Programmes →
            </button>
          )}
        </div>
      </div>
    );
  }

  const bars = program!.template.weeks.map(w => templateWeekLoad(w));
  const maxBar = Math.max(...bars, 1);
  const focusLabel = acclimatation ? "S0 · Acclimatation" : `S${curWi + 1}/${program!.weeks_count}`;

  if (compact) {
    return (
      <div style={{
        display: "flex", alignItems: "center", gap: 8,
        background: "#fff", border: `1px solid ${alpha(CLR.accent, 0.18)}`, borderRadius: RADIUS.control,
        padding: "5px 8px",
      }}>
        <span style={{ flexShrink: 0, fontSize: FS.sm }}>{programSportEmoji(program!.sport)}</span>
        <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: FS["2xs"], fontWeight: FW.bold, color: CLR.ink, fontFamily: FONT.mono }}>
          {program!.name}
        </span>
        <span style={{ flexShrink: 0, fontSize: FS["2xs"], color: CLR.muted, fontWeight: FW.bold }}>{focusLabel}</span>
      </div>
    );
  }

  return (
    <div style={{ padding: flush ? "4px 0 12px" : "10px 18px", display: "flex", alignItems: "center", gap: 12 }}>
      {/* Sport icon */}
      <div style={{ width: 38, height: 38, borderRadius: RADIUS.control, background: dark ? "rgba(255,255,255,.08)" : CLR.page, display: "flex", alignItems: "center", justifyContent: "center", fontSize: FS["2xl"], flexShrink: 0 }}>
        {programSportEmoji(program!.sport)}
      </div>

      {/* Info */}
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: FS.base, fontWeight: FW.bold, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", letterSpacing: LS.tight, fontFamily: FONT.mono, color: dark ? "#fff" : CLR.ink }}>
          {program!.name}
        </div>
        <div style={{ fontSize: FS.xs, color: dark ? "rgba(255,255,255,.55)" : CLR.muted, marginTop: 1 }}>
          {focusLabel}
        </div>
      </div>

      {/* Load bars */}
      {!hideBars && <div style={{ display: "flex", gap: 2, alignItems: "flex-end", height: 28, flexShrink: 0 }}>
        {bars.map((b, i) => (
          <div key={i} style={{
            width: 10, borderRadius: "2px 2px 0 0",
            height: Math.max(4, Math.round((b / maxBar) * 24)),
            background: weekLoadColor(b, maxBar),
            outline: i === curWi ? `2px solid ${CLR.accent}` : "none",
            outlineOffset: 1,
          }} />
        ))}
      </div>}

      {/* Actions */}
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexShrink: 0 }}>
        {inviteCoachAction}
        {onEdit && (
          <button data-tour="modifier-btn" onClick={onEdit} style={{ padding: "6px 12px", borderRadius: RADIUS.chip, border: `1.5px solid ${alpha(CLR.accent, 0.25)}`, cursor: "pointer", background: "#fff", color: CLR.accent, fontWeight: FW.bold, fontSize: FS.xs }}>
            ✏️ Modifier<span className="tour-lock">🔒</span>
          </button>
        )}
        {onStop && (
          <button onClick={onStop} style={{ padding: "6px 10px", borderRadius: RADIUS.chip, border: `1.5px solid ${alpha(CLR.accent, 0.25)}`, cursor: "pointer", background: "#fff", color: CLR.accent, fontWeight: FW.bold, fontSize: FS.xs }}>
            Arrêter
          </button>
        )}
      </div>
    </div>
  );
}
