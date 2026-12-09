"use client";

import { useState } from "react";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import {
  SPORT_CATALOG, SPORT_FAMILIES, GROUPED_FAMILIES, TOP_SPORTS,
  catalogEntry, entryLabel, findCatalogEntry, searchSports, fold,
} from "@/lib/sportCatalog";
import { CLR, FS, FW, LS, RADIUS, SHADOW, alpha, FONT, TYPE } from "@/lib/theme";

/* Bloc « Sport » partagé par « Générer une séance » (SessionQuickFill) et « Générer un programme »
   (ProgramCriteriaModal) — POC https://claude.ai/artifact/RdwmSKtebsstSN4P1bwNzK, 2026-10-03.
   3 couches :
   1. 8 cartes, le sport du profil en tête s'il est hors de ces 8 ;
   2. une recherche instantanée sur tout le catalogue (synonymes compris), l'IA en dernière ligne ;
   3. « + Plus de sports » ouvre le catalogue par famille (Rééducation et Concours à 2 niveaux) :
      panneau qui monte du bas en mobile, fenêtre centrée en desktop.
   Le composant ne fait aucun appel : il remonte une valeur du catalogue (onSelect) ou un texte libre
   à analyser (onAnalyze), chaque parent garde son appel à /api/sports/custom. */

type Props = {
  value: string;                    // valeur du catalogue sélectionnée, "" sinon
  customLabel?: string | null;      // sport libre déjà analysé (affiché en ✓)
  profileSport?: string | null;
  analyzing?: boolean;
  analysisFailed?: boolean;
  initialQuery?: string;
  onSelect: (value: string) => void;
  onAnalyze: (text: string) => void;
  /* Sur fond sombre (onboarding vécu, 20/11) : pastilles, recherche et suggestions translucides. Le catalogue
     « Tous les sports » reste la feuille blanche de l'app. */
  dark?: boolean;
};

const chip = (on: boolean, dashed = false): React.CSSProperties => ({
  padding: "7px 13px", borderRadius: RADIUS.pill, cursor: "pointer", whiteSpace: "nowrap",
  border: on ? `2px solid ${CLR.accent}` : dashed ? `2px dashed ${alpha(CLR.accent, 0.45)}` : "2px solid rgba(0,0,0,0.08)",
  background: on ? alpha(CLR.accent, 0.10) : "#fff",
  color: on ? CLR.accent : dashed ? CLR.accent : CLR.text2,
  fontWeight: FW.semibold, fontSize: FS.base, fontFamily: "inherit",
});

const darkChip = (on: boolean, dashed = false): React.CSSProperties => ({
  padding: "9px 14px", borderRadius: RADIUS.pill, cursor: "pointer", whiteSpace: "nowrap", color: "#fff",
  border: on ? `2px solid ${CLR.accentPale}` : dashed ? `1.5px dashed ${alpha(CLR.accentPale, 0.6)}` : "1.5px solid rgba(255,255,255,.12)",
  background: on ? alpha(CLR.accentStrong, 0.32) : "rgba(255,255,255,.06)",
  fontWeight: FW.bold, fontSize: FS.md, fontFamily: "inherit",
});

export default function SportPicker({ value, customLabel, profileSport, analyzing, analysisFailed, initialQuery, onSelect, onAnalyze, dark = false }: Props) {
  /* Thème clair (app) ou sombre (onboarding vécu) : seules les surfaces changent. */
  const c = dark
    ? { chip: darkChip, fieldBg: "rgba(255,255,255,.06)", fieldBorder: "1.5px solid rgba(255,255,255,.14)", ink: "#fff", muted: "rgba(255,255,255,.55)", rowBg: alpha(CLR.ink, 0.92), rowLine: "1px solid rgba(255,255,255,.08)", accent: CLR.accentPale }
    : { chip, fieldBg: "#fff", fieldBorder: "1.5px solid rgba(0,0,0,.10)", ink: CLR.ink, muted: CLR.muted, rowBg: "#fff", rowLine: "1px solid rgba(0,0,0,.08)", accent: CLR.accent };
  const { isMd } = useBreakpoint();
  const [query, setQuery] = useState(initialQuery ?? "");
  const [sheetOpen, setSheetOpen] = useState(false);
  const [openFam, setOpenFam] = useState<string | null>(null);
  // Fermeture animée du catalogue (fond / croix) ; pick() ferme sans animation.
  const { close: closeSheet, exitClass } = useExitAnimation(() => setSheetOpen(false));

  // Couche 1 : sport du profil en tête s'il est hors des 8 (pousse la dernière carte).
  const profileEntry = findCatalogEntry(profileSport);
  const top = [...TOP_SPORTS];
  if (profileEntry && !top.includes(profileEntry.value)) { top.unshift(profileEntry.value); top.pop(); }
  const selected = catalogEntry(value);
  const selectedOutside = selected && !top.includes(selected.value);

  const hits = searchSports(query);
  const showSugg = fold(query).trim().length >= 2;

  function pick(v: string) { onSelect(v); setQuery(""); setSheetOpen(false); }
  function analyze() { const t = query.trim(); if (!t) return; onAnalyze(t); setQuery(""); }

  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {top.map(v => {
          const e = catalogEntry(v)!;
          return <button key={v} type="button" style={c.chip(value === v)} onClick={() => pick(v)}>{e.icon} {e.label}</button>;
        })}
        <button type="button" style={c.chip(false, true)} onClick={() => { setSheetOpen(true); setOpenFam(selected && GROUPED_FAMILIES[selected.fam] ? selected.fam : null); }}>+ Plus de sports</button>
      </div>

      {(selectedOutside || customLabel) && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10, background: dark ? alpha(CLR.accentStrong, 0.18) : alpha(CLR.accent, 0.06), border: dark ? `1.5px solid ${alpha(CLR.accentPale, 0.5)}` : `1px solid ${alpha(CLR.accent, 0.22)}`, borderRadius: RADIUS.control, padding: "9px 12px", fontSize: FS.md, color: c.ink }}>
          <span>✓</span>
          <b style={{ color: c.accent }}>{selectedOutside ? `${selected!.icon} ${entryLabel(selected!)}` : customLabel}</b>
          {!selectedOutside && <span style={{ marginLeft: "auto", fontSize: FS.sm, color: c.muted }}>analysé par l&apos;IA</span>}
        </div>
      )}

      {/* Couche 2 : recherche. Suggestions en flux (pas en surcouche) : rien n'est rogné dans un
          tiroir qui défile. */}
      <div style={{ position: "relative", marginTop: 10 }}>
        <span style={{ position: "absolute", left: 12, top: 11, fontSize: FS.md, color: c.muted }}>🔍</span>
        <input
          value={query}
          onChange={e => setQuery(e.target.value)}
          onKeyDown={e => {
            if (e.key !== "Enter" || !showSugg) return;
            e.preventDefault();
            if (hits.length) pick(hits[0].entry.value); else analyze();
          }}
          placeholder="Cherche ton sport (ex. hyrox, genou, kitesurf)"
          style={{ width: "100%", boxSizing: "border-box", fontSize: FS.xl, border: c.fieldBorder, borderRadius: RADIUS.control, padding: "10px 12px 10px 36px", fontFamily: "inherit", background: c.fieldBg, color: c.ink, outline: "none" }}
        />
      </div>
      {showSugg && (
        <div style={{ marginTop: 6, border: dark ? "1px solid rgba(255,255,255,.14)" : "1px solid rgba(0,0,0,.10)", borderRadius: RADIUS.control, overflow: "hidden", background: c.rowBg }}>
          {hits.map(({ entry, hit }, k) => (
            <button key={entry.value} type="button" onClick={() => pick(entry.value)}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, width: "100%", textAlign: "left", border: 0, borderTop: k ? c.rowLine : 0, background: c.rowBg, padding: "10px 12px", fontSize: FS.md, fontWeight: FW.semibold, color: c.ink, cursor: "pointer", fontFamily: "inherit" }}>
              <span>{entry.icon} {hit !== entry.label ? `${hit} → ${entryLabel(entry)}` : entryLabel(entry)}</span>
              <span style={{ ...TYPE.eyebrow, color: c.muted, whiteSpace: "nowrap" }}>{entry.fam}</span>
            </button>
          ))}
          <button type="button" onClick={analyze} disabled={analyzing}
            style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, width: "100%", textAlign: "left", border: 0, borderTop: hits.length ? c.rowLine : 0, background: c.rowBg, padding: "10px 12px", fontSize: FS.md, fontWeight: FW.bold, color: c.accent, cursor: "pointer", fontFamily: "inherit" }}>
            <span>✨ Analyser « {query.trim()} » avec l&apos;IA</span>
            <span style={{ ...TYPE.eyebrow, color: c.muted }}>{hits.length ? "autre" : "aucun résultat"}</span>
          </button>
        </div>
      )}
      {analyzing && <p style={{ fontSize: FS.sm, color: c.muted, marginTop: 6 }}>Analyse de ton sport…</p>}
      {analysisFailed && !analyzing && <p style={{ fontSize: FS.sm, color: dark ? CLR.dangerPale : CLR.danger, marginTop: 6 }}>Analyse indisponible : contenu générique utilisé à la place.</p>}

      {/* Couche 3 : catalogue complet par famille. */}
      {sheetOpen && (
        <div className={exitClass} onClick={closeSheet} style={{ position: "fixed", inset: 0, zIndex: 2147483300, background: alpha(CLR.night, 0.4), display: "flex", alignItems: isMd ? "center" : "flex-end", justifyContent: "center", padding: isMd ? 24 : 0 }}>
          <div role="dialog" aria-label="Tous les sports" onClick={e => e.stopPropagation()}
            style={{ width: "100%", maxWidth: 560, maxHeight: isMd ? "80dvh" : "82dvh", background: "#fff", color: CLR.ink, borderRadius: isMd ? RADIUS.card : "24px 24px 0 0", boxShadow: isMd ? SHADOW.modal : undefined, display: "flex", flexDirection: "column", animation: isMd ? "modalIn .2s ease-out" : "sheetInUp .22s ease-out", paddingBottom: isMd ? 0 : "env(safe-area-inset-bottom, 0px)" }}>
            <div style={{ padding: "14px 20px 12px", borderBottom: "1px solid rgba(0,0,0,.08)", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <b style={{ fontFamily: FONT.display, fontSize: FS["2xl"] }}>Tous les sports</b>
              <button type="button" onClick={closeSheet} aria-label="Fermer" style={{ width: 32, height: 32, borderRadius: RADIUS.pill, border: 0, background: CLR.surfaceAlt, cursor: "pointer", color: CLR.text2 }}>✕</button>
            </div>
            <div style={{ overflowY: "auto", padding: "4px 20px 20px" }}>
              {SPORT_FAMILIES.map(fam => {
                const items = SPORT_CATALOG.filter(s => s.fam === fam);
                const group = GROUPED_FAMILIES[fam];
                return (
                  <div key={fam} style={{ marginTop: 16 }}>
                    <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 8 }}>{fam}</div>
                    {group ? (
                      <>
                        <button type="button" style={chip(items.some(i => i.value === value))} onClick={() => setOpenFam(openFam === fam ? null : fam)}>
                          {group.icon} {fam} {openFam === fam ? "▴" : "▾"}
                        </button>
                        {openFam === fam && (
                          <div style={{ marginTop: 8, padding: 10, borderRadius: RADIUS.control, background: CLR.surfaceAlt }}>
                            <div style={{ ...TYPE.eyebrow, color: CLR.muted, marginBottom: 8 }}>{group.sub}</div>
                            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                              {items.map(s => <button key={s.value} type="button" style={chip(value === s.value)} onClick={() => pick(s.value)}>{s.icon} {s.label}</button>)}
                            </div>
                          </div>
                        )}
                      </>
                    ) : (
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {items.map(s => <button key={s.value} type="button" style={chip(value === s.value)} onClick={() => pick(s.value)}>{s.icon} {s.label}</button>)}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
