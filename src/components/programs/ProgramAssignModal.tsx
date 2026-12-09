"use client";

import { useState } from "react";
import { notifyOnboardingProgressSoon } from "@/lib/onboardingProgress";
import type { CoachAthlete } from "@/types";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { WIZARD_BANNER_H } from "@/components/paywall/UnsavedBanner";
import { DARK_CARD_BG, CLR, FS, FW, LS, RADIUS, GRAD, FONT } from "@/lib/theme";
import { WellnessCardPreview, CoachSelectedAthletesPreview } from "@/components/paywall/FrisePreviews";

interface Props {
  programId: string;
  programName: string;
  athletes: CoachAthlete[];
  selfUserId?: string;
  onClose: () => void;
  onAssigned: () => void;
  /* Wizard onboarding (2026-09-02) : préselectionne plusieurs sportifs d'un coup (3 démo + invités
     réels) plutôt qu'un seul — absent = comportement inchangé ([athletes[0].id]). */
  initialSelectedIds?: string[];
  /* Wizard onboarding (2026-09-03) : bande d'habillage (dots + eyebrow + titre + sous-titre)
     injectée au-dessus du titre réel — absent = comportement inchangé (usage in-app). */
  wizardHero?: React.ReactNode;
  /* Wizard onboarding (2026-09-04) : masque le "✕" (on veut inciter la config, pas offrir une
     sortie) et affiche "←" (retour à l'étape wizard précédente) à la place — absents = comportement
     inchangé (usage in-app : "✕" visible, pas de "←"). */
  hideClose?: boolean;
  onBack?: () => void;
  /* Wizard onboarding (2026-09-02) : préremplit la date de départ à aujourd'hui plutôt qu'au lundi
     suivant — objectif : que le sportif ait des données dans son planning dès la fin du wizard,
     sans attendre. Absent = comportement inchangé (in-app : lundi prochain, un vrai départ
     d'entraînement mi-semaine est un cas rare, pas le bon défaut pour un usage réel). Reste
     éditable via les raccourcis/le champ date, comme toujours. */
  defaultStartDate?: "nextMonday" | "today";
  /* Wizard onboarding (2026-09-02, demande explicite de Gildas) : "Plus tard" — l'assignation ne
     doit pas être obligatoire, ni côté coach ni côté sportif. Absent = pas de lien (usage in-app,
     `hideClose` y est de toute façon absent donc le "✕" reste le moyen de sortir sans assigner). */
  onSkip?: () => void;
  skipLabel?: string;
  /* Wizard onboarding (2026-09-14, retour explicite de Gildas) : le vrai point forme saisi à
     wizard_activate (score + comportements), pour que WellnessCardPreview reprenne exactement ce
     que le sportif vient de remplir plutôt qu'une démo figée — absent = repli sur la démo
     (usage in-app, aucune notion de "step précédent" ici). */
  athleteWellness?: { score: number; behaviors: string[] };
}

function nextMonday(): string {
  const d = new Date();
  const day = d.getDay();
  const diff = day === 0 ? 1 : 8 - day;
  d.setDate(d.getDate() + diff);
  return d.toISOString().split("T")[0];
}

function todayISO(): string {
  return new Date().toISOString().split("T")[0];
}

function addWeeks(dateStr: string, weeks: number): string {
  const d = new Date(dateStr);
  d.setDate(d.getDate() + weeks * 7);
  return d.toISOString().split("T")[0];
}

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "short" });
}

export default function ProgramAssignModal({ programId, programName, athletes, selfUserId, onClose, onAssigned, initialSelectedIds, wizardHero, hideClose, onBack, defaultStartDate = "nextMonday", onSkip, skipLabel, athleteWellness }: Props) {
  const { isMd } = useBreakpoint();
  const { close, exitClass } = useExitAnimation(onClose);
  const heroOnLeft = !!wizardHero && isMd;
  const isSelfMode = athletes.length === 0 && !!selfUserId;
  const monNext = nextMonday();
  const [selectedAthleteIds, setSelectedAthleteIds] = useState<string[]>(initialSelectedIds ?? (athletes[0] ? [athletes[0].id] : []));
  const [startDate, setStartDate] = useState(defaultStartDate === "today" ? todayISO() : monNext);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  function toggleAthlete(id: string) {
    setSelectedAthleteIds(prev => prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]);
  }

  async function assignOne(body: Record<string, string>): Promise<{ ok: true } | { ok: false; reason: string }> {
    const res = await fetch(`/api/programs/${programId}/assign`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      /* Départ aujourd'hui → la 1re séance du programme tombe aujourd'hui (semaine type décalée,
         écarts gardés), pour qu'il y ait une vraie séance à ajuster dès le jour même. */
      body: JSON.stringify({ ...body, align_first_session: body.start_date === todayISO() }),
    });
    if (res.ok) return { ok: true };
    if (res.status === 409) return { ok: false, reason: "déjà assigné" };
    const d = await res.json().catch(() => ({}));
    return { ok: false, reason: d.error ?? "erreur" };
  }

  async function handleAssign() {
    if (!isSelfMode && selectedAthleteIds.length === 0) return;
    if (!startDate) return;
    setLoading(true);
    setError("");
    try {
      if (isSelfMode) {
        const result = await assignOne({ start_date: startDate, user_id: selfUserId! });
        if (!result.ok) {
          setError(result.reason === "déjà assigné" ? "Ce sportif suit déjà ce programme." : result.reason);
          return;
        }
        setSuccess(true);
        notifyOnboardingProgressSoon(0); setTimeout(() => { onAssigned(); onClose(); }, 1400);
        return;
      }

      const results = await Promise.all(selectedAthleteIds.map(async id => {
        const athlete = athletes.find(a => a.id === id);
        const body: Record<string, string> = { start_date: startDate, athlete_id: id };
        if (athlete?.user_id) body.user_id = athlete.user_id;
        const r = await assignOne(body);
        return { name: athlete?.name ?? "—", ...r };
      }));
      const failed = results.filter(r => !r.ok) as { name: string; reason: string }[];
      const succeeded = results.filter(r => r.ok);

      if (failed.length === 0) {
        setSuccess(true);
        notifyOnboardingProgressSoon(0); setTimeout(() => { onAssigned(); onClose(); }, 1400);
      } else {
        onAssigned(); // rafraîchit la liste — les réussites restent acquises même si certaines ont échoué
        const failText = failed.map(f => `${f.name} (${f.reason})`).join(", ");
        setError(succeeded.length > 0 ? `Assigné à ${succeeded.length} sportif(s). Échec pour ${failText}.` : `Échec pour ${failText}.`);
      }
    } finally {
      setLoading(false);
    }
  }

  /* Drawer docké à droite sur desktop, plein écran mobile (2026-09-04, même shell que
     ProgramCriteriaModal.tsx/InviteModal.tsx — appliqué aussi bien pour l'onboarding que pour
     l'usage in-app, demande explicite de Gildas : "onboarding comme inapp"). */
  return (
    <div
      className={exitClass}
      style={{
        position: "fixed", top: wizardHero ? WIZARD_BANNER_H : 0, right: 0, bottom: 0, left: 0, background: "rgba(0,0,0,.72)",
        backdropFilter: "blur(16px)", WebkitBackdropFilter: "blur(16px)",
        display: "flex", alignItems: "stretch", justifyContent: heroOnLeft ? "flex-start" : (isMd ? "flex-end" : "stretch"),
        zIndex: 2147483100, overflow: "hidden",
      }}
      onClick={e => { if (e.target === e.currentTarget) close(); }}
    >
      {heroOnLeft && (
        <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "64px 48px 0", background: DARK_CARD_BG }}>
          <div style={{ maxWidth: 480, width: "100%" }}>
            {wizardHero}
            {/* 2026-09-14, retour explicite de Gildas — remplace la 1re tentative (ligne dépliée
                /coach/athletes) : côté sportif, WellnessCardPreview (carte complète wellness +
                l'action Alléger/Surcharger/Maintenir, même composant que PricingPriming.tsx/
                DecisionStep.tsx) ; côté coach, une grille de CoachControlPreview pour les vrais
                sportifs sélectionnés (2 colonnes, plus petit qu'en prod), même action en jeu. */}
            <div style={{ marginTop: 22 }}>
              {isSelfMode ? (
                <WellnessCardPreview score={athleteWellness?.score} behaviors={athleteWellness?.behaviors} />
              ) : (
                <CoachSelectedAthletesPreview
                  names={selectedAthleteIds.map(id => athletes.find(a => a.id === id)?.name?.split(" ")[0]).filter((n): n is string => !!n)}
                />
              )}
            </div>
          </div>
        </div>
      )}
      <div style={{
        background: "#fff",
        boxShadow: isMd ? "-32px 0 80px rgba(0,0,0,.30)" : "none",
        borderRadius: isMd ? "24px 0 0 24px" : 0,
        width: isMd ? "50vw" : "100%", maxWidth: isMd ? "50vw" : "100%",
        height: wizardHero ? `calc(100dvh - ${WIZARD_BANNER_H}px)` : "100dvh",
        display: "flex", flexDirection: "column", overflow: "hidden",
        animation: isMd ? "drawerInRight 0.22s cubic-bezier(0.2,0,0,1)" : "modalIn 0.18s cubic-bezier(0.2,0,0,1)",
      }}>
        <div style={{ flex: 1, overflowY: "auto", padding: "28px 28px 20px" }}>
          {/* Hero déplacé tout en haut de la zone scrollable sur mobile (2026-09-08, fix suite
              retour de Gildas — la 1re version le laissait coincé entre le header "Assigner le
              programme" et la liste, hors de propos) : même ordre que les 5 autres écrans du wizard
              (ProgramCreatePicker.tsx et suivants) — hero d'abord, puis le header du composant. Seule
              la bannière prix (position:fixed, au-dessus de tout) reste sticky. */}
          {wizardHero && !isMd && <div style={{ margin: "-28px -28px 20px" }}>{wizardHero}</div>}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 6 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              {onBack && <button onClick={onBack} aria-label="Retour" style={{ background: "none", border: "none", cursor: "pointer", color: CLR.muted, fontSize: FS["3xl"], padding: "4px 6px", borderRadius: RADIUS.chip, flexShrink: 0, marginLeft: -6 }}>←</button>}
              <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, color: CLR.ink, letterSpacing: LS.tight }}>Assigner le programme</div>
            </div>
            {!hideClose && <button onClick={close} style={{ background: "none", border: "none", cursor: "pointer", fontSize: FS["2xl"], color: "#999" }}>✕</button>}
          </div>
          <div style={{ fontSize: FS.base, color: CLR.muted, marginBottom: 22 }}>{programName}</div>

          {success ? (
            <div style={{ textAlign: "center", padding: "30px 0 40px" }}>
              <div style={{ fontSize: FS["7xl"] }}>✅</div>
              <div style={{ fontSize: FS.lg, fontWeight: FW.bold, color: CLR.success, marginTop: 10 }}>
                {isSelfMode || selectedAthleteIds.length <= 1 ? "Programme assigné !" : `Programme assigné à ${selectedAthleteIds.length} sportifs !`}
              </div>
              <div style={{ fontSize: FS.sm, color: CLR.muted, marginTop: 6 }}>Les séances ont été générées dans le planning.</div>
            </div>
          ) : (
            <>
              {/* Athletes — or self-mode */}
              {isSelfMode ? (
                <div style={{ padding: "11px 14px", borderRadius: RADIUS.control, border: `2px solid ${CLR.accent}`, background: CLR.accentTint, marginBottom: 20 }}>
                  <div style={{ fontSize: FS.base, fontWeight: FW.bold, color: CLR.ink }}>Démarrer pour moi ✓</div>
                  <div style={{ fontSize: FS.xs, color: CLR.muted }}>Le programme sera ajouté à votre planning</div>
                </div>
              ) : (
                <div style={{ marginBottom: 20 }}>
                  <div style={{ fontSize: FS.sm, fontWeight: FW.bold, color: CLR.muted, fontFamily: FONT.mono, textTransform: "uppercase", letterSpacing: LS.wide, marginBottom: 10 }}>
                    Sportif{selectedAthleteIds.length > 1 ? "s" : ""} {selectedAthleteIds.length > 0 && `(${selectedAthleteIds.length})`}
                  </div>
                  <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    {athletes.map(a => {
                      const checked = selectedAthleteIds.includes(a.id);
                      return (
                        <button
                          key={a.id}
                          onClick={() => toggleAthlete(a.id)}
                          style={{
                            display: "flex", alignItems: "center", justifyContent: "space-between",
                            padding: "11px 14px", borderRadius: RADIUS.control, cursor: "pointer",
                            border: checked ? `2px solid ${CLR.accent}` : `2px solid ${CLR.line}`,
                            background: checked ? CLR.accentTint : CLR.surfaceAlt,
                            textAlign: "left",
                          }}
                        >
                          <div>
                            <div style={{ fontSize: FS.base, fontWeight: FW.bold, color: CLR.ink }}>{a.name}</div>
                            {a.sport && <div style={{ fontSize: FS.xs, color: CLR.muted }}>{a.sport}</div>}
                          </div>
                          <div style={{
                            width: 20, height: 20, borderRadius: RADIUS.chip, flexShrink: 0,
                            border: checked ? "none" : `2px solid ${CLR.lineStrong}`,
                            background: checked ? CLR.accent : "transparent",
                            display: "flex", alignItems: "center", justifyContent: "center",
                          }}>
                            {checked && <span style={{ color: "#fff", fontSize: FS.sm, fontWeight: FW.black }}>✓</span>}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Date */}
              <div style={{ marginBottom: 16 }}>
                <div style={{ fontSize: FS.sm, fontWeight: FW.bold, color: CLR.muted, fontFamily: FONT.mono, textTransform: "uppercase", letterSpacing: LS.wide, marginBottom: 10 }}>
                  Début du programme
                </div>
                {/* "Aujourd'hui" ajouté (2026-09-02, retour de Gildas : "c'est pas évident que le
                    défaut c'est aujourd'hui") — sans lui, aucun des 3 raccourcis existants ne
                    correspondait au défaut du wizard, donc rien ne s'affichait sélectionné même si
                    `startDate` valait bien aujourd'hui. `flexWrap` : 4 chips passent sur 2 lignes
                    sur un mobile étroit plutôt que de s'écraser. */}
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 10 }}>
                  {[
                    { label: "Aujourd'hui", value: todayISO() },
                    { label: `Lundi prochain (${fmtDate(monNext)})`, value: monNext },
                    { label: `+2 sem. (${fmtDate(addWeeks(monNext, 2))})`, value: addWeeks(monNext, 2) },
                    { label: `+1 mois (${fmtDate(addWeeks(monNext, 4))})`, value: addWeeks(monNext, 4) },
                  ].map(opt => (
                    <button
                      key={opt.value}
                      onClick={() => setStartDate(opt.value)}
                      style={{
                        flex: "1 1 auto", minWidth: 90, padding: "7px 6px", borderRadius: RADIUS.control, cursor: "pointer", fontSize: FS.xs, fontWeight: FW.semibold,
                        border: startDate === opt.value ? `2px solid ${CLR.accent}` : `2px solid ${CLR.line}`,
                        background: startDate === opt.value ? CLR.accentTint : CLR.surfaceAlt,
                        color: startDate === opt.value ? CLR.accent : CLR.text2,
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
                <input
                  type="date"
                  value={startDate}
                  onChange={e => setStartDate(e.target.value)}
                  style={{
                    width: "100%", padding: "10px 14px", borderRadius: RADIUS.control,
                    border: `2px solid ${CLR.line}`, fontSize: FS.base, outline: "none", boxSizing: "border-box",
                  }}
                />
              </div>

              {error && <div style={{ color: CLR.accent, fontSize: FS.base, marginBottom: 10 }}>{error}</div>}
            </>
          )}
        </div>

        {/* Footer — flex item non-scrollable, en dehors de la zone scrollable (2026-09-08, même
            fix que ci-dessus : plus de `position:sticky`/gradient à stop en pourcentage, remplacé
            par le pattern déjà établi ailleurs dans l'app — flexShrink:0 + fond opaque simple). */}
        {!success && (
          <div style={{ flexShrink: 0, padding: "14px 28px 20px", background: "#fff", borderTop: "1px solid rgba(0,0,0,.08)" }}>
            <button
              onClick={handleAssign}
              disabled={(!isSelfMode && selectedAthleteIds.length === 0) || !startDate || loading}
              style={{
                width: "100%", padding: "14px", borderRadius: RADIUS.card, border: "none",
                cursor: (isSelfMode || selectedAthleteIds.length > 0) && !loading ? "pointer" : "not-allowed",
                background: (isSelfMode || selectedAthleteIds.length > 0) && !loading ? GRAD.cta : CLR.line,
                color: (isSelfMode || selectedAthleteIds.length > 0) && !loading ? "#fff" : CLR.subtle,
                fontWeight: FW.bold, fontSize: FS.md,
              }}
            >
              {loading
                ? "Génération des séances…"
                : isSelfMode
                  ? "Démarrer ce programme"
                  : selectedAthleteIds.length > 1
                    ? `Assigner à ${selectedAthleteIds.length} sportifs`
                    : "Assigner le programme"}
            </button>
            {onSkip && (
              <button
                onClick={onSkip}
                style={{ width: "100%", padding: "10px", marginTop: 4, background: "none", border: "none", color: CLR.muted, fontSize: FS.base, fontWeight: FW.bold, cursor: "pointer" }}
              >
                {skipLabel ?? "Plus tard"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
