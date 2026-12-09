"use client";

import { useState } from "react";
import { WeekSessionCard, type SessionLike } from "@/components/calendar/DayColumn";
import { NO_ADJUST, adjustDifficultyCharge, type ChargeAdjust } from "@/lib/chargeAdjust";
import ChargeAdjustPicker, { chargePreviewLine } from "@/components/sessions/ChargeAdjustPicker";
import { wellnessColor } from "@/lib/wellness";
import type { CoachAthlete } from "@/types";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { CLR, FS, FW, LS, RADIUS, GRAD, alpha, FONT, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

function scoreColor(s: number) { return wellnessColor(s); }


interface DuplicateModalProps {
  session: SessionLike;
  /* Réglage Intensité / Séries / Répétitions (chargeAdjust.ts), toujours transmis, même à zéro. */
  onDuplicate: (newDate: string, targetAthleteIds: string[] | undefined, adjust: ChargeAdjust) => Promise<void>;
  onClose: () => void;
  /* Coach uniquement — permet de dupliquer vers un ou plusieurs sportifs différents de celui
     actuellement consulté, même pattern que ReconduireModal.athletes/sourceAthleteId. Absent =
     comportement inchangé pour WeekClient (sportif, pas d'autre destinataire possible). */
  athletes?: CoachAthlete[];
  sourceAthleteId?: string;
  /* Date proposée à l'ouverture ("↻ Reconduire" du bandeau programme : semaine suivante). */
  defaultDate?: string;
}

export default function DuplicateModal({ session, onDuplicate, onClose, athletes = [], sourceAthleteId, defaultDate }: DuplicateModalProps) {
  const { isMd } = useBreakpoint();
  const { close, exitClass } = useExitAnimation(onClose);
  const [newDate, setNewDate] = useState(defaultDate ?? session.date);
  const [adjust, setAdjust] = useState<ChargeAdjust>(NO_ADJUST);
  const [saving, setSaving] = useState(false);
  const [recipients, setRecipients] = useState<string[]>(() => sourceAthleteId ? [sourceAthleteId] : []);

  const showRecipients = athletes.length > 0;
  function toggleRecipient(id: string) {
    setRecipients(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }
  const canDuplicate = !showRecipients || recipients.length > 0;

  async function handleDuplicate() {
    if (!canDuplicate) return;
    setSaving(true);
    await onDuplicate(newDate, showRecipients ? recipients : undefined, adjust);
    setSaving(false);
  }

  const newDiff = adjustDifficultyCharge(session.target_difficulty ?? 6, adjust);
  const previewSession: SessionLike = {
    id: session.id, date: newDate, name: session.name, notes: session.notes,
    duration: session.duration ?? null, rpe: null, done: false, target_difficulty: newDiff,
  };

  return (
    <div
      className={exitClass}
      style={{
        position: "fixed", inset: 0, background: "rgba(0,0,0,0.72)",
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
        height: "100dvh", display: "flex", flexDirection: "column", overflow: "hidden",
        animation: isMd ? "drawerInRight 0.22s cubic-bezier(0.2,0,0,1)" : "modalIn 0.18s cubic-bezier(0.2,0,0,1)",
      }}>
        <div style={{ padding: "24px 24px 0", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.bold, letterSpacing: LS.tight }}>Dupliquer</div>
          <button onClick={close} style={{ width: 32, height: 32, borderRadius: RADIUS.control, background: CLR.page, border: "none", cursor: "pointer", fontSize: FS.lg, color: CLR.text2, flexShrink: 0 }}>✕</button>
        </div>

        <div style={{ flex: 1, overflowY: "auto", padding: "16px 24px 20px" }}>
          <div style={{ fontSize: FS.base, color: CLR.text2, marginBottom: 18, lineHeight: 1.4 }}>
            Une copie de la séance sera créée à la date choisie.
          </div>

          {/* New date */}
          <div style={{ marginBottom: 20 }}>
            <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 7 }}>Nouvelle date</div>
            <input
              type="date" value={newDate} onChange={e => setNewDate(e.target.value)}
              style={{ width: "100%", background: CLR.surfaceAlt, border: "1px solid rgba(0,0,0,.10)", borderRadius: RADIUS.block, padding: "13px 14px", fontSize: FS.xl, color: CLR.ink, fontFamily: "inherit", outline: "none", boxSizing: "border-box" as const }}
            />
          </div>

          <ChargeAdjustPicker value={adjust} onChange={setAdjust} />

          {/* Sportifs destinataires — coach uniquement */}
          {showRecipients && (
            <div style={{ marginBottom: 20 }}>
              <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 7 }}>
                Dupliquer vers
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

          {/* Aperçu — même carte que le planning (WeekSessionCard), diff avant/après si la charge
              a été ajustée. Lecture seule (onComplete/onEdit/onDuplicate no-op). */}
          <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 10 }}>
            Aperçu de la copie
          </div>
          <WeekSessionCard
            session={previewSession}
            onComplete={() => {}}
            onEdit={() => {}}
            onDuplicate={() => {}}
            hideActions
            cardStyle={{ cursor: "default" }}
            renderExerciseLine={chargePreviewLine(adjust)}
          />
        </div>

        <div style={{
          flexShrink: 0, display: "flex", gap: 10, alignItems: "center",
          padding: "16px 24px 20px", borderTop: `1px solid ${CLR.page}`, background: "#fff",
        }}>
          <button onClick={close} style={{ background: CLR.surfaceAlt, border: "none", borderRadius: RADIUS.control, padding: "11px 20px", fontSize: FS.md, cursor: "pointer", color: CLR.text2 }}>
            Annuler
          </button>
          <button
            onClick={handleDuplicate} disabled={saving || !canDuplicate}
            style={{ ...buttonStyle("primary", "md"), flex: 1, opacity: canDuplicate ? 1 : 0.5 }}
          >
            {saving ? "..." : recipients.length > 1 ? `⎘ Dupliquer (${recipients.length})` : "⎘ Dupliquer"}
          </button>
        </div>
      </div>
    </div>
  );
}
