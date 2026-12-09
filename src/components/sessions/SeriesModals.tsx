"use client";

import { pressable } from "@/lib/pressable";
import { useState } from "react";
import ChargeAdjustPicker from "@/components/sessions/ChargeAdjustPicker";
import { NO_ADJUST, type ChargeAdjust } from "@/lib/chargeAdjust";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";

/* Fenêtres des séances en série (2026-11-01, façon Google Agenda), communes à l'éditeur de
   programme et au Planning sportif / coach :
   - SeriesChoiceModal : « Cette séance seulement / Celle-ci et les suivantes (jusqu'à …) » après
     une modification, un déplacement ou une suppression. Le fond ne ferme pas la fenêtre.
   - RepeatModal : « Répéter chaque semaine jusqu'à … » + progression (ChargeAdjustPicker). */

const OVERLAY: React.CSSProperties = { position: "fixed", inset: 0, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, zIndex: 2147483300 };
const CARD: React.CSSProperties = { background: "#fff", color: CLR.ink, borderRadius: 30, maxWidth: 420, width: "100%", boxShadow: SHADOW.modal, animation: "modalIn 0.18s cubic-bezier(0.2,0,0,1)" };
const TITLE: React.CSSProperties = { fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, letterSpacing: LS.tight, lineHeight: 1.25 };
const SELECT: React.CSSProperties = { padding: "4px 6px", borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.15)", fontSize: FS.md, fontWeight: FW.bold, background: "#fff", color: CLR.ink, fontFamily: "inherit" };
const PRIMARY: React.CSSProperties = { width: "100%", padding: "13px 0", borderRadius: RADIUS.control, border: "none", background: GRAD.cta, color: "#fff", fontWeight: FW.bold, fontSize: FS.md, cursor: "pointer", boxShadow: SHADOW.ctaSm };
const SECONDARY: React.CSSProperties = { padding: "12px 18px", borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.10)", background: CLR.surfaceAlt, color: CLR.text2, fontWeight: FW.bold, fontSize: FS.md, cursor: "pointer" };

function Radio({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <div {...pressable(onClick)} aria-pressed={on} onClick={onClick} style={{ display: "flex", alignItems: "center", gap: 10, padding: "13px 14px", borderRadius: RADIUS.block, border: `1.5px solid ${on ? CLR.accent : "rgba(0,0,0,.08)"}`, background: on ? alpha(CLR.accent, 0.04) : "#fff", marginBottom: 8, cursor: "pointer", fontSize: FS.md, fontWeight: FW.semibold, color: CLR.ink }}>
      <span style={{ width: 18, height: 18, borderRadius: "50%", border: `2px solid ${on ? CLR.accent : CLR.faint}`, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center" }}>
        {on && <span style={{ width: 8, height: 8, borderRadius: "50%", background: CLR.accent }} />}
      </span>
      {children}
    </div>
  );
}

export function SeriesChoiceModal({ title, summary, untilOptions, defaultAll = true, confirmLabel = "OK", onConfirm, onCancel }: {
  title: string;
  summary?: string;
  /** Présent : « Celle-ci et les suivantes, jusqu'à [▾] ». Dernière option sélectionnée par défaut. */
  untilOptions?: { value: string; label: string }[];
  defaultAll?: boolean;
  confirmLabel?: string;
  onConfirm: (all: boolean, until: string | null) => void;
  /** Absent : pas de bouton Annuler (« Cette séance seulement » fait office de choix par défaut). */
  onCancel?: () => void;
}) {
  const [all, setAll] = useState(defaultAll);
  const [until, setUntil] = useState(untilOptions?.length ? untilOptions[untilOptions.length - 1].value : null);
  return (
    <div style={OVERLAY}>
      <div style={{ ...CARD, padding: 28 }}>
        <div style={{ ...TITLE, marginBottom: summary ? 6 : 18 }}>{title}</div>
        {summary && <div style={{ fontSize: FS.base, color: CLR.text2, marginBottom: 18, lineHeight: 1.45 }}>{summary}</div>}
        <Radio on={!all} onClick={() => setAll(false)}>Cette séance seulement</Radio>
        <Radio on={all} onClick={() => setAll(true)}>
          {untilOptions?.length ? (
            <span>Celle-ci et les suivantes, jusqu&apos;à{" "}
              <select value={until ?? ""} onClick={e => e.stopPropagation()} onChange={e => { setUntil(e.target.value); setAll(true); }} style={SELECT}>
                {untilOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            </span>
          ) : <span>Celle-ci et les suivantes</span>}
        </Radio>
        <button onClick={() => onConfirm(all, all ? until : null)} style={{ ...PRIMARY, marginTop: 12 }}>{confirmLabel}</button>
        {onCancel && <button onClick={onCancel} style={{ ...SECONDARY, width: "100%", marginTop: 8 }}>Annuler</button>}
      </div>
    </div>
  );
}

export function RepeatModal({ sessionName, dayLabel, untilOptions, untilDate, onConfirm, onCancel }: {
  sessionName: string;
  /** « lundi » */
  dayLabel: string;
  /** Programme : semaines possibles (« S4 »). */
  untilOptions?: { value: string; label: string }[];
  /** Planning : date de fin libre (valeur par défaut, ISO). */
  untilDate?: string;
  onConfirm: (until: string, step: ChargeAdjust) => void;
  onCancel: () => void;
}) {
  const [until, setUntil] = useState(untilOptions?.length ? untilOptions[untilOptions.length - 1].value : (untilDate ?? ""));
  const [step, setStep] = useState<ChargeAdjust>(NO_ADJUST);
  return (
    <div style={OVERLAY}>
      <div style={{ ...CARD, maxHeight: "92dvh", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ overflowY: "auto", padding: 28 }}>
          <div style={{ ...TITLE, marginBottom: 16 }}>Répéter « {sessionName} »</div>
          <div style={{ fontSize: FS.md, fontWeight: FW.semibold, marginBottom: 18, display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
            Chaque {dayLabel}, jusqu&apos;{untilOptions ? "à" : "au"}
            {untilOptions ? (
              <select value={until} onChange={e => setUntil(e.target.value)} style={SELECT}>
                {untilOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : (
              <input type="date" value={until} onChange={e => setUntil(e.target.value)} style={{ ...SELECT, fontSize: FS.lg }} />
            )}
          </div>
          <ChargeAdjustPicker value={step} onChange={setStep} title="Progression chaque semaine" />
        </div>
        <div style={{ flexShrink: 0, padding: "20px 28px 20px", borderTop: "1px solid rgba(0,0,0,.08)", display: "flex", gap: 8 }}>
          <button onClick={onCancel} style={SECONDARY}>Annuler</button>
          <button disabled={!until} onClick={() => until && onConfirm(until, step)} style={{ ...PRIMARY, flex: 1, width: "auto", opacity: until ? 1 : .5 }}>↻ Répéter</button>
        </div>
      </div>
    </div>
  );
}

/** Ligne du tiroir : « ↻ Chaque lundi jusqu'au 30/11 » ou bouton « ↻ Répéter chaque semaine ». */
/* Pastille de contexte (09/12/2026, POC « Séance épurée » v6) : même forme que la pastille de date du tiroir. */
export const CONTEXT_CHIP: React.CSSProperties = { height: 36, padding: "0 12px", borderRadius: RADIUS.pill, background: CLR.page, border: "none", display: "inline-flex", alignItems: "center", gap: 7, fontSize: FS.md, fontWeight: FW.bold, color: CLR.slate, fontFamily: "inherit", cursor: "pointer", whiteSpace: "nowrap", maxWidth: "100%" };
export const ChipChevron = () => <svg width={10} height={10} viewBox="0 0 10 10" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M2 3.5l3 3 3-3" fill="none" stroke={CLR.muted} strokeWidth={1.6} strokeLinecap="round" /></svg>;
/* « Mar. 8 déc. » : la date du tiroir en pastille, le sélecteur natif posé par-dessus, invisible. */
export function chipDate(d: string): string {
  const [y, m, day] = d.split("-").map(Number);
  if (!y || !m || !day) return d;
  const dt = new Date(y, m - 1, day, 12);
  const wd = ["Dim.", "Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam."][dt.getDay()];
  const mo = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."][m - 1];
  return `${wd} ${day} ${mo}${y !== new Date().getFullYear() ? ` ${y}` : ""}`;
}
export function DateChip({ value, onChange }: { value: string; onChange: (d: string) => void }) {
  return (
    <label style={{ ...CONTEXT_CHIP, position: "relative" }}>
      <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true" style={{ flexShrink: 0 }}><rect x="2" y="3" width="12" height="11" rx="2.5" fill="none" stroke={CLR.slate} strokeWidth={1.6} /><path d="M2 6.5h12M5.5 1.5v3M10.5 1.5v3" stroke={CLR.slate} strokeWidth={1.6} strokeLinecap="round" /></svg>
      {chipDate(value)}
      <ChipChevron />
      <input type="date" value={value} onChange={e => e.target.value && onChange(e.target.value)} aria-label="Date de la séance"
        style={{ position: "absolute", inset: 0, opacity: 0, width: "100%", height: "100%", border: 0, padding: 0, cursor: "pointer", fontSize: FS.xl }} />
    </label>
  );
}
const RepeatIcon = () => <svg width={16} height={16} viewBox="0 0 16 16" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M3 7a5 5 0 0 1 8.6-3.4M13 9a5 5 0 0 1-8.6 3.4" fill="none" stroke={CLR.slate} strokeWidth={1.6} strokeLinecap="round" /><path d="M11.8 1.2v2.6H9.2M4.2 14.8v-2.6h2.6" fill="none" stroke={CLR.slate} strokeWidth={1.6} strokeLinecap="round" strokeLinejoin="round" /></svg>;

/** Pastille du tiroir : « ↻ Chaque lundi jusqu'au 30/11 » ou « ↻ Une fois », qui ouvre la répétition. */
export function SeriesRow({ label, onRepeat }: { label: string | null; onRepeat?: () => void }) {
  if (!label && !onRepeat) return null;
  const text = (label ?? "Une fois").replace(/^↻\s*/, "");
  if (!onRepeat) return <span style={{ ...CONTEXT_CHIP, cursor: "default" }}><RepeatIcon /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{text}</span></span>;
  return (
    <button type="button" onClick={onRepeat} aria-label={label ? `Répétition : ${text}` : "Répéter cette séance"} style={CONTEXT_CHIP}>
      <RepeatIcon /><span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{text}</span><ChipChevron />
    </button>
  );
}
