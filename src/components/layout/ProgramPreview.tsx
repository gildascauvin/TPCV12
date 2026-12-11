"use client";

import { useEffect, useRef, useState } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { weekLoadColor } from "@/lib/weekLoad";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import type { ActivityPreview } from "@/lib/activityStatus";
import { CLR, FS, FW, LS, RADIUS, FONT } from "@/lib/theme";

/* Haut de la feuille Programme (07/12/2026, POC Vg35) : la même carte avec ou sans programme, puisqu'un
   programme n'est qu'un modèle de séances. Barres = charge prévue de chaque semaine (somme des difficultés, lib/weekLoad ; hauteur relative à la plus chargée), semaines passées
   estompées, celle-ci cerclée, semaines vides en pointillés, 🏆 sur la semaine d'un test prévu. Puis séances par
   semaine, fin (du programme, sinon dernière séance prévue), séances à venir, et « Reconduire » qui prolonge
   cette fin. Téléphone : empilé. Ordinateur : barres serrées à gauche, chiffres à droite (la feuille fait 936 px). */

const INK = CLR.ink, MUTED = CLR.muted;
const day = (d: string) => format(new Date(`${d}T12:00:00`), "d MMM", { locale: fr }).replace(".", "");

export default function ProgramPreview({ preview, emoji, title, tag, onRename, onReconduire, who, narrow = false }: {
  preview: ActivityPreview;
  emoji: string;
  title: string;
  /** « S3 sur 8 » avec un programme. */
  tag?: string | null;
  /** Séances libres : renommer la semaine affichée (remplace le champ « Nom de la semaine »). */
  onRename?: (value: string | null) => void;
  /** Reconduire la semaine affichée (absent si elle n'a pas de séance). */
  onReconduire?: () => void;
  /** Côté coach : prénom du sportif. */
  who?: string | null;
  /** Mise en page téléphone quelle que soit la fenêtre (feuille étroite de l'onboarding). */
  narrow?: boolean;
}) {
  const bp = useBreakpoint();
  const isMd = bp.isMd && !narrow;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(title);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => { if (!editing) setValue(title); }, [title, editing]);
  useEffect(() => { if (editing) input.current?.select(); }, [editing]);
  const save = () => { setEditing(false); const v = value.trim(); if (v !== title) onRename?.(v || null); };

  const { weeks } = preview;
  const n = weeks.length;
  const facts: [string, string][] = [
    [String(preview.perWeek), "séances par semaine"],
    preview.end ? [day(preview.end), preview.endIsProgram ? "fin du programme" : "dernière séance prévue"] : ["Rien", "de prévu à venir"],
    [String(preview.upcoming), preview.upcoming > 1 ? "séances à venir" : "séance à venir"],
  ];
  const BAR = 26, GAP = 8;
  const maxLoad = Math.max(1, ...weeks.map(w => w.load ?? 0));

  const chart = (
    <div role="img" aria-label={`Charge prévue sur ${n} semaines`} style={{
      display: "flex", alignItems: "flex-end", gap: isMd ? GAP : n > 9 ? 4 : 6, height: isMd ? 132 : 104, paddingTop: 24,
      width: isMd ? n * BAR + (n - 1) * GAP : "100%", flexShrink: 0,
    }}>
      {weeks.map((w, i) => {
        const empty = w.load == null;
        const h = empty ? 20 : Math.max(14, Math.round((w.load! / maxLoad) * 100));
        const edge = i >= n - 2 ? { right: 0 } : i <= 1 ? { left: 0 } : { left: "50%", transform: "translateX(-50%)" };
        return (
          <div key={w.monday} style={{ flex: isMd ? `0 0 ${BAR}px` : 1, height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "flex-end", gap: 5, position: "relative" }}>
            {w.trophy && (
              <span style={{ position: "absolute", top: -24, ...edge, fontFamily: FONT.mono, fontSize: FS["2xs"], fontWeight: FW.bold, whiteSpace: "nowrap", background: INK, color: "#fff", borderRadius: RADIUS.pill, padding: "2px 7px" }}>🏆 {w.trophy}</span>
            )}
            <span style={{
              width: "100%", height: `${h}%`, borderRadius: RADIUS.chip, boxSizing: "border-box",
              background: empty ? "transparent" : weekLoadColor(w.load!, maxLoad),
              border: empty ? "1.5px dashed rgba(0,0,0,.2)" : "none",
              opacity: w.when === "past" && !empty ? 0.38 : 1,
              boxShadow: w.when === "cur" ? `0 0 0 2px #fff, 0 0 0 3.5px ${INK}` : "none",
            }} />
            <span style={{ height: 12, fontFamily: FONT.mono, fontSize: FS["2xs"], fontWeight: FW.bold, color: INK, whiteSpace: "nowrap" }}>{w.when === "cur" ? "Auj." : ""}</span>
          </div>
        );
      })}
    </div>
  );

  const reconduire = onReconduire && (
    <button type="button" onClick={onReconduire} className="tpc-press" style={{
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8, width: "100%", height: 44, marginTop: isMd ? 16 : 14,
      borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.1)", background: CLR.surfaceAlt, color: INK, cursor: "pointer",
      fontFamily: "inherit", fontSize: FS.md, fontWeight: FW.heavy, transition: "transform .12s, filter .12s",
    }}>
      <span aria-hidden style={{ fontSize: FS.xl }}>↻</span>Reconduire la semaine
    </button>
  );

  return (
    <div style={{ background: "#fff", border: "1px solid rgba(0,0,0,.08)", borderRadius: RADIUS.card, padding: isMd ? "18px 22px 20px" : "16px 16px 14px", boxShadow: "0 2px 10px rgba(0,0,0,.03)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, paddingRight: 34 /* la croix de la feuille */ }}>
        <span aria-hidden style={{ width: 36, height: 36, borderRadius: "50%", background: CLR.page, display: "grid", placeItems: "center", fontSize: FS["2xl"], flexShrink: 0 }}>{emoji}</span>
        <div style={{ flex: 1, minWidth: 0 }}>
          {who && <div style={{ fontSize: FS.sm, fontWeight: FW.heavy, color: MUTED }}>{who}</div>}
          {editing ? (
            <input ref={input} value={value} onChange={e => setValue(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); if (e.key === "Escape") { setValue(title); setEditing(false); } }}
              placeholder="Séances libres" aria-label="Nom de la semaine"
              style={{ width: "100%", height: 38, borderRadius: RADIUS.control, border: "1px solid rgba(0,0,0,.14)", padding: "0 10px", fontSize: FS.xl, fontWeight: FW.bold, fontFamily: "inherit", color: INK, outline: "none", boxSizing: "border-box" }} />
          ) : (
            <button type="button" disabled={!onRename} onClick={() => setEditing(true)} aria-label={onRename ? `Renommer : ${title}` : undefined}
              style={{ maxWidth: "100%", display: "flex", alignItems: "center", gap: 6, border: 0, background: "none", padding: 0, cursor: onRename ? "pointer" : "default", fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, color: INK, letterSpacing: LS.snug, textAlign: "left" }}>
              <span style={{ whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{title}</span>
              {onRename && <span aria-hidden style={{ fontSize: FS.base, color: MUTED, flexShrink: 0 }}>✎</span>}
            </button>
          )}
        </div>
        {tag && <span style={{ fontFamily: FONT.mono, fontSize: FS.sm, fontWeight: FW.bold, color: INK, background: CLR.page, borderRadius: RADIUS.pill, padding: "4px 10px", whiteSpace: "nowrap", flexShrink: 0 }}>{tag}</span>}
      </div>

      {isMd ? (
        <div style={{ display: "flex", alignItems: "flex-end", gap: 36, marginTop: 14 }}>
          {chart}
          <div style={{ flex: 1, minWidth: 0, paddingBottom: 17 }}>
            {/* Sur une ligne, comme sur téléphone (07/12, Gildas). */}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 16 }}>
              {facts.map(([big, small], i) => (
                <div key={small} style={{ fontSize: FS.base, color: MUTED, lineHeight: 1.3, paddingLeft: i ? 16 : 0, borderLeft: i ? "1px solid rgba(0,0,0,.07)" : "none" }}>
                  <div style={{ fontSize: FS["4xl"], fontWeight: FW.heavy, color: INK, marginBottom: 2, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{big}</div>
                  {small}
                </div>
              ))}
            </div>
            {reconduire}
          </div>
        </div>
      ) : (
        <>
          <div style={{ marginTop: 10 }}>{chart}</div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0,1fr))", gap: 8, marginTop: 12, borderTop: "1px solid rgba(0,0,0,.07)", paddingTop: 12 }}>
            {facts.map(([big, small]) => (
              <div key={small} style={{ fontSize: FS.sm, color: MUTED, lineHeight: 1.3 }}>
                <div style={{ fontSize: FS["2xl"], fontWeight: FW.heavy, color: INK, marginBottom: 2, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{big}</div>
                {small}
              </div>
            ))}
          </div>
          {reconduire}
        </>
      )}
    </div>
  );
}
