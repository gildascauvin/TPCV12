"use client";

import { useState } from "react";
import { WeekSessionCard, type SessionLike } from "@/components/calendar/DayColumn";
import { NO_ADJUST, adjustNotesCharge, adjustDifficultyCharge, type ChargeAdjust } from "@/lib/chargeAdjust";
import ChargeAdjustPicker, { chargePreviewLine } from "@/components/sessions/ChargeAdjustPicker";
import { wellnessColor } from "@/lib/wellness";
import type { CoachAthlete } from "@/types";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { CLR, FS, FW, LS, RADIUS, GRAD, alpha, FONT, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

function scoreColor(s: number) { return wellnessColor(s); }

const DAY_LABELS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/* Positionnel (index de jour Lun=0..Dim=6) plutôt que basé sur des dates réelles — permet à ce
   même modal de reconduire une semaine réelle (/week, /coach/planning, dates concrètes) OU une
   semaine de template local (ProgramBuilderModal, clés "Lun".."Dim", aucune date, aucune DB tant
   que le programme n'est pas sauvegardé). Chaque appelant traduit dayIndex → sa propre notion de
   "jour" (date réelle ou clé de jour du template). */
export interface ReconduireDaySlot { sessions: SessionLike[] }
export interface ReconduireOutputRow { dayIndex: number; name: string; notes: string; target_difficulty: number; /** id de la séance reconduite (série dans l'éditeur de programme) */ sourceId?: string }

interface ReconduireModalProps {
  daySlots: ReconduireDaySlot[]; // 7 entrées, Lun → Dim, dans l'ordre
  title?: string;
  onClose: () => void;
  /* targetAthleteIds : présent seulement quand `athletes` est fourni (contexte coach) — un ou
     plusieurs sportifs destinataires, jamais forcément le sportif consulté actuellement (voir
     "Sportifs destinataires" ci-dessous). Absent pour les 2 autres appelants (WeekClient — sportif
     sur sa propre semaine, ProgramBuilderModal — template local sans notion d'athlète). */
  onConfirm: (weeks: ReconduireOutputRow[][], targetAthleteIds?: string[]) => Promise<void>; // 1 à 8 semaines, progression cumulée
  /* Coach uniquement — permet de reconduire la semaine vers un ou plusieurs sportifs différents de
     celui actuellement consulté, même idée que le sélecteur multi-destinataires de
     CoachSessionModal ("Sportifs destinataires"). Absent = comportement inchangé pour WeekClient/
     ProgramBuilderModal (aucun sélecteur affiché). */
  athletes?: CoachAthlete[];
  sourceAthleteId?: string;
  /** Wizard onboarding — voir la même doc sur AddSessionModalProps.topOffset. */
  topOffset?: number;
}


export default function ReconduireModal({ daySlots, title, onClose, onConfirm, athletes = [], sourceAthleteId, topOffset }: ReconduireModalProps) {
  const { isMd } = useBreakpoint();
  const { close, exitClass } = useExitAnimation(onClose);
  const [adjust, setAdjust] = useState<ChargeAdjust>(NO_ADJUST);
  // Reconduire sur plusieurs semaines (2026-11-01) : le réglage s'applique chaque semaine (S+2 = 2 fois).
  const [nWeeks, setNWeeks] = useState(1);
  const [saving, setSaving] = useState(false);
  const [recipients, setRecipients] = useState<string[]>(() => sourceAthleteId ? [sourceAthleteId] : []);

  const showRecipients = athletes.length > 0;
  function toggleRecipient(id: string) {
    setRecipients(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  const totalSessions = daySlots.reduce((n, s) => n + s.sessions.length, 0);
  const canConfirm = totalSessions > 0 && (!showRecipients || recipients.length > 0);

  async function handleConfirm() {
    if (!canConfirm) return;
    setSaving(true);
    const weeks: ReconduireOutputRow[][] = Array.from({ length: nWeeks }, (_, w) => {
      const a: ChargeAdjust = { inten: adjust.inten * (w + 1), vol: adjust.vol * (w + 1) };
      const rows: ReconduireOutputRow[] = [];
      daySlots.forEach((slot, dayIndex) => {
        slot.sessions.forEach(s => {
          const notes = adjustNotesCharge(s.notes, a) ?? "";
          const target_difficulty = adjustDifficultyCharge(s.target_difficulty ?? 6, a);
          rows.push({ dayIndex, name: s.name, notes, target_difficulty, sourceId: s.id });
        });
      });
      return rows;
    });
    await onConfirm(weeks, showRecipients ? recipients : undefined);
    setSaving(false);
  }

  return (
    <div
      className={exitClass}
      style={{
        position: "fixed", top: topOffset ?? 0, right: 0, bottom: 0, left: 0, background: "rgba(0,0,0,0.72)",
        backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
        display: "flex", alignItems: "stretch", justifyContent: isMd ? "flex-end" : "stretch",
        zIndex: 2147483100, overflow: "hidden",
      }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
    >
      <div style={{
        background: "#fff", color: CLR.ink,
        boxShadow: isMd ? "-32px 0 80px rgba(0,0,0,.30)" : "none",
        borderRadius: isMd ? "24px 0 0 24px" : 0,
        width: isMd ? "50vw" : "100%", maxWidth: isMd ? "50vw" : "100%",
        height: topOffset ? `calc(100dvh - ${topOffset}px)` : "100dvh", display: "flex", flexDirection: "column", overflow: "hidden",
        animation: isMd ? "drawerInRight 0.22s cubic-bezier(0.2,0,0,1)" : "modalIn 0.18s cubic-bezier(0.2,0,0,1)",
      }}>
        <div style={{ padding: "24px 24px 0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.bold, letterSpacing: LS.tight }}>{title ?? "Reconduire la semaine"}</div>
          <button onClick={close} style={{ width: 32, height: 32, borderRadius: RADIUS.control, background: CLR.page, border: "none", cursor: "pointer", fontSize: FS.lg, color: CLR.text2, flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px 0" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, background: CLR.surfaceAlt, borderRadius: RADIUS.block, padding: "10px 14px", marginBottom: 18 }}>
            <div>
              <div style={{ fontSize: FS.md, fontWeight: FW.heavy, color: CLR.ink }}>Nombre de semaines</div>
              <div style={{ fontSize: FS.sm, color: CLR.muted, marginTop: 2 }}>Ajoutées à la suite</div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
              <button aria-label="Une semaine de moins" disabled={nWeeks <= 1} onClick={() => setNWeeks(n => Math.max(1, n - 1))} style={{ width: 34, height: 34, borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.12)", background: "#fff", fontSize: FS["2xl"], color: CLR.ink, cursor: "pointer", opacity: nWeeks <= 1 ? .35 : 1 }}>−</button>
              <b style={{ minWidth: 40, textAlign: "center", fontSize: FS.lg }}>{nWeeks}</b>
              <button aria-label="Une semaine de plus" disabled={nWeeks >= 8} onClick={() => setNWeeks(n => Math.min(8, n + 1))} style={{ width: 34, height: 34, borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.12)", background: "#fff", fontSize: FS["2xl"], color: CLR.ink, cursor: "pointer", opacity: nWeeks >= 8 ? .35 : 1 }}>+</button>
            </div>
          </div>

          <ChargeAdjustPicker value={adjust} onChange={setAdjust} title={nWeeks > 1 ? "Progression chaque semaine" : "Charge de la semaine reconduite"} />

          {/* Aperçu — scroll horizontal par jour, mêmes composants séance/exercice que le planning
              (WeekSessionCard, DayColumn.tsx) plutôt qu'une liste de cartes diff maison. Sessions
              en lecture seule (onComplete/onEdit/onDuplicate no-op) : ce n'est qu'un aperçu avant
              confirmation, pas un éditeur. */}
          <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 10 }}>
            {nWeeks > 1 ? "Aperçu de la 1re semaine" : "Aperçu des modifications"}
          </div>
          {totalSessions === 0 ? (
            <div style={{ fontSize: FS.base, color: CLR.muted, fontStyle: "italic", textAlign: "center", padding: "12px 0", marginBottom: 20 }}>
              Aucune séance cette semaine à reconduire.
            </div>
          ) : (
            <div style={{
              display: "grid", gridTemplateColumns: "repeat(7, var(--wk-col, 280px))", gap: 10,
              overflowX: "auto", scrollSnapType: "x proximity", scrollbarWidth: "thin" as const,
              margin: "0 -24px 20px", padding: "2px 24px 6px",
            }}>
              {daySlots.map((slot, dayIndex) => (
                <div key={dayIndex} style={{ scrollSnapAlign: "start", display: "flex", flexDirection: "column", gap: 8, minWidth: 0 }}>
                  <div style={{ ...TYPE.eyebrowSm, color: CLR.muted }}>
                    {DAY_LABELS[dayIndex]}
                  </div>
                  {slot.sessions.length === 0 && (
                    <div style={{ fontSize: FS["2xs"], color: CLR.muted, textAlign: "center", border: "0.5px dashed rgba(0,0,0,0.12)", borderRadius: RADIUS.control, padding: "11px 4px" }}>
                      Repos / libre
                    </div>
                  )}
                  {slot.sessions.map(s => {
                    const newDiff = adjustDifficultyCharge(s.target_difficulty ?? 6, adjust);
                    const previewSession: SessionLike = {
                      id: s.id, date: s.date, name: s.name, notes: s.notes,
                      duration: s.duration ?? null, rpe: null, done: false, target_difficulty: newDiff,
                    };
                    return (
                      <WeekSessionCard
                        key={s.id}
                        session={previewSession}
                        onComplete={() => {}}
                        onEdit={() => {}}
                        onDuplicate={() => {}}
                        hideActions
                        cardStyle={{ cursor: "default" }}
                        renderExerciseLine={chargePreviewLine(adjust)}
                      />
                    );
                  })}
                </div>
              ))}
            </div>
          )}

          {/* Sportifs destinataires — coach uniquement, sous l'aperçu (demandé explicitement). */}
          {showRecipients && (
            <div style={{ marginBottom: 18 }}>
              <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 10 }}>
                Reconduire vers
                {recipients.length > 0 && (
                  <span style={{ marginLeft: 8, background: CLR.accent, color: "#fff", borderRadius: RADIUS.pill, padding: "2px 7px", fontSize: FS["2xs"] }}>
                    {recipients.length}
                  </span>
                )}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {athletes.map(a => {
                  const checked = recipients.includes(a.id);
                  return (
                    <button
                      key={a.id}
                      onClick={() => toggleRecipient(a.id)}
                      style={{
                        display: "flex", alignItems: "center", gap: 10,
                        background: checked ? CLR.accentTint : "#fff",
                        border: checked ? `1.5px solid ${alpha(CLR.accent, 0.35)}` : "1.5px solid rgba(0,0,0,.09)",
                        borderRadius: RADIUS.block, padding: "10px 12px",
                        cursor: "pointer", textAlign: "left",
                        transition: "background-color .15s ease, border-color .15s ease, color .15s ease, transform .12s ease, filter .12s ease",
                      }}
                    >
                      <div style={{
                        width: 20, height: 20, borderRadius: RADIUS.chip, flexShrink: 0,
                        background: checked ? CLR.accent : CLR.page,
                        border: checked ? "none" : "1.5px solid rgba(0,0,0,.14)",
                        display: "flex", alignItems: "center", justifyContent: "center",
                      }}>
                        {checked && <span style={{ color: "#fff", fontSize: FS.base, lineHeight: 1, fontWeight: FW.black }}>✓</span>}
                      </div>
                      <span style={{ flex: 1, fontSize: FS.base, fontWeight: FW.bold, color: CLR.ink, lineHeight: 1.2 }}>
                        {a.name}
                        {a.id === sourceAthleteId && <span style={{ ...TYPE.eyebrowSm, marginLeft: 5, color: CLR.subtle }}>actuel</span>}
                      </span>
                      <span style={{ fontFamily: FONT.mono, fontSize: FS.base, fontWeight: FW.bold, color: scoreColor(a.wellness_score), flexShrink: 0 }}>{a.wellness_score}</span>
                    </button>
                  );
                })}
              </div>
              {recipients.length === 0 && (
                <div style={{ fontSize: FS.sm, color: CLR.danger, marginTop: 8 }}>Sélectionne au moins un sportif.</div>
              )}
            </div>
          )}
        </div>

        <div style={{
          flexShrink: 0, display: "flex", gap: 10, alignItems: "center",
          padding: "16px 24px 20px", borderTop: `1px solid ${CLR.page}`, background: "#fff",
        }}>
          <span style={{ fontSize: FS.sm, color: CLR.subtle, flex: 1 }}>{totalSessions} séance{totalSessions > 1 ? "s" : ""} concernée{totalSessions > 1 ? "s" : ""}</span>
          <button onClick={close} style={{ background: CLR.surfaceAlt, border: "none", borderRadius: RADIUS.control, padding: "11px 20px", fontSize: FS.md, cursor: "pointer", color: CLR.text2 }}>
            Annuler
          </button>
          <button
            onClick={handleConfirm}
            disabled={saving || !canConfirm}
            style={{ ...buttonStyle("primary", "md"), opacity: canConfirm ? 1 : 0.5 }}
          >
            {saving ? "..." : recipients.length > 1 ? `Reconduire (${recipients.length}) →` : "Reconduire →"}
          </button>
        </div>
      </div>
    </div>
  );
}
