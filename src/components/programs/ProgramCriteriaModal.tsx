"use client";

import SportPicker from "@/components/programs/SportPicker";
import { weaknessKeyFor } from "@/lib/sportCatalog";
import { useState, useRef } from "react";
import type { ProgramTemplate, ProgramLevel, ProgramFocus } from "@/types";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { WIZARD_BANNER_H } from "@/components/paywall/UnsavedBanner";
import { DARK_CARD_BG, CLR, FS, FW, LS, RADIUS, GRAD, alpha, FONT } from "@/lib/theme";
import { guessSportChip, WEAKNESSES_BY_SPORT } from "@/lib/sportCategories";
import { PlanningPreview } from "@/components/paywall/FrisePreviews";
import { METRIC_DISPLAY, type MetricKey } from "@/lib/testNorms";

const IMPORT_DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

function fileToBase64(file: File): Promise<{ data: string; mediaType: string }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      const match = result.match(/^data:([^;]+);base64,(.*)$/);
      if (!match) { reject(new Error("Fichier illisible")); return; }
      resolve({ mediaType: match[1], data: match[2] });
    };
    reader.onerror = () => reject(new Error("Fichier illisible"));
    reader.readAsDataURL(file);
  });
}



// Wording/icônes repris du POC (FOCUS_META) — pilote réellement ProgramFocus (shapeForCycle),
// pas juste une étiquette narrative. "technique"/"combat"/"autre" (ProgramFocus valides mais pas
// exposés ici) restent accessibles uniquement en modifiant le state directement si besoin futur.
const FOCUS_META: { value: ProgramFocus; icon: string; label: string }[] = [
  { value: "volume", icon: "📈", label: "Augmenter mon volume d'entraînement" },
  { value: "intensite", icon: "🔥", label: "Progresser en intensité" },
  { value: "competition", icon: "🎯", label: "Préparer une échéance précise" },
  { value: "mixte", icon: "⚖️", label: "Un peu de tout, rester régulier" },
];

// Niveau retiré (2026-08-05, même décision que le POC) : `baseDiff` démarre sur une ancre neutre
// fixe (6/10 = "intermédiaire") pour tout le monde plutôt qu'un niveau auto-déclaré peu fiable —
// l'ajustement individuel réel viendrait de l'autorégulation/wellness, pas d'une étiquette.
const NEUTRAL_LEVEL: ProgramLevel = "intermediaire";

const WEEK_DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
// Toujours un multiple de 4 semaines — aligné sur les blocs de périodisation
// MEV/Surcharge/MRV/Deload du générateur (voir generate/route.ts).
const DURATIONS = [4, 8, 12] as const;

export interface ProgramMeta {
  sport: string;
  level: ProgramLevel;
  focus: ProgramFocus;
  days: string[];
  duration: 4 | 8 | 12;
  /* Origine enregistrée avec le programme (programReveal.ts). */
  origin?: "template" | "generated" | "imported" | "blank";
  /* Objectif choisi dans « Pour quel objectif ? » (P3, 24/11) : suivi au démarrage du programme. */
  objective?: string;
}

// Sport libre non couvert par les 9 cartes ci-dessus (2026-08-06, carte "Autre") — /api/sports/custom
// vérifie d'abord si le texte matche déjà un des 31 curriculums existants (aucune génération dans
// ce cas), sinon appelle Claude pour un contenu adapté (exercices + menu de faiblesses), injecté
// dans /api/programs/generate via customExercises/customWeaknessMeta. "failed" = repli silencieux
// sur le contenu générique "Autre" déjà existant, jamais d'écran cassé.
type CustomSportState =
  | { status: "matched"; sportLabel: string }
  | { status: "generated"; sportLabel: string; exercises: Record<string, string[]>; weaknessOptions: { key: string; label: string }[]; weaknessMeta: Record<string, { extraLine: string; typeHints: string[] }>; sessionLabels?: Record<string, string> }
  | { status: "failed" };

interface Props {
  /* Fixé par le picker "+ Nouveau" (ProgramCreatePicker.tsx via ProgramLibraryPage.tsx) — plus une
     bascule interne : chaque méthode de création (Générer/Importer/Modèle/Vierge) est une carte à
     plat de ce picker, pas une alternative à découvrir à l'intérieur d'un même écran (benchmark
     Drive/Notion, plusieurs tours de conversation avec Gildas — remplace d'abord une carte
     collapsante, puis un menu ancré, avant de converger sur le drawer à cartes). */
  mode: "criteria" | "import";
  onClose: () => void;
  /* Retour au picker (1 niveau), distinct de onClose (ferme tout, retour à la liste) — demandé
     explicitement par Gildas pour pouvoir changer de méthode sans repartir de zéro. */
  onBack: () => void;
  onGenerate: (template: ProgramTemplate, meta: ProgramMeta) => void;
  /* Sport déjà connu par l'appelant (onboarding : sport_2a, ou programme claimé) — remplace la
     sélection de chips par un pill statique, jamais éditable ici. Absent = comportement inchangé
     (sélection libre), utilisé par ProgramLibraryPage.tsx. */
  lockedSport?: string;
  /* Wizard onboarding (2026-09-03) : bande d'habillage (dots + eyebrow + titre + sous-titre) —
     absent = comportement inchangé (usage in-app). Sur desktop, colonne à GAUCHE du drawer
     (2026-09-04), inline en haut du drawer sur mobile — voir ProgramCreatePicker.tsx. */
  wizardHero?: React.ReactNode;
  /* Wizard onboarding (2026-09-04) : masque le "✕" — on veut inciter la configuration plutôt
     qu'offrir une sortie, "←" (onBack) reste le seul moyen de reculer. Absent = comportement
     inchangé (usage in-app). */
  hideClose?: boolean;
  /* « Un programme fait pour cet objectif » (P3, 24/11) : critères pré-remplis depuis l'objectif
     (sport, progresser en intensité, durée calée sur l'échéance, point faible qui le travaille). */
  prefill?: { sport?: string | null; focus?: ProgramFocus; duration?: 4 | 8 | 12; weaknesses?: string[]; objective?: string };
}

export default function ProgramCriteriaModal({ mode, onClose, onBack, onGenerate, lockedSport, wizardHero, hideClose, prefill }: Props) {
  const { isMd } = useBreakpoint();
  const { close, exitClass } = useExitAnimation(onClose);
  const heroOnLeft = !!wizardHero && isMd;
  const importMode = mode === "import";
  const [sport, setSport] = useState(lockedSport || prefill?.sport || "");
  const [focus, setFocus] = useState<ProgramFocus | "">(prefill?.focus ?? "");
  const [days, setDays] = useState<string[]>(["Lun", "Mer", "Ven"]);
  const [duration, setDuration] = useState<4 | 8 | 12>(prefill?.duration ?? 8);
  const [weaknesses, setWeaknesses] = useState<string[]>(prefill?.weaknesses ?? []);
  const objective = prefill?.objective?.startsWith("metric:") ? prefill.objective : null;
  const [loading, setLoading] = useState(false);
  const [sportDescription, setSportDescription] = useState("");
  const [analyzing, setAnalyzing] = useState(false);
  const [customSport, setCustomSport] = useState<CustomSportState | null>(null);

  // Import d'un programme existant (photo/texte) — voir `mode` ci-dessus pour le choix d'UX.
  const [importText, setImportText] = useState("");
  const [importPhotoFile, setImportPhotoFile] = useState<File | null>(null);
  const [importAnalyzing, setImportAnalyzing] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const importFileInputRef = useRef<HTMLInputElement>(null);
  // Mutuellement exclusifs dans l'UI (remplir l'un vide l'autre, voir plus bas) — priorité au
  // fichier si jamais les deux étaient non-vides malgré tout, filet de sécurité pas un cas normal.
  const canSubmitImport = importText.trim().length > 0 || !!importPhotoFile;

  async function handleImportAnalyze() {
    if (!canSubmitImport || importAnalyzing) return;
    setImportAnalyzing(true);
    setImportError(null);
    try {
      const body: { text?: string; imageBase64?: string; imageMediaType?: string } = {};
      if (importPhotoFile) {
        const { data, mediaType } = await fileToBase64(importPhotoFile);
        body.imageBase64 = data;
        body.imageMediaType = mediaType;
      } else {
        body.text = importText.trim();
      }
      const res = await fetch("/api/programs/import", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.ok || !data?.template) {
        setImportError(data?.error ?? "On n'a pas réussi à lire ce programme. Réessaie ou colle-le en texte.");
        return;
      }
      const template = data.template as ProgramTemplate;
      const days = IMPORT_DAYS.filter(d => template.weeks.some(w => (w[d] ?? []).length > 0));
      // duration = vraie longueur de l'import (ProgramLibraryPage enregistre weeks_count depuis le template).
      const meta: ProgramMeta = { sport: "Programme importé", level: NEUTRAL_LEVEL, focus: "mixte", days, duration: template.weeks.length as ProgramMeta["duration"], origin: "imported" };
      onGenerate(template, meta);
    } catch {
      setImportError("On n'a pas réussi à lire ce programme. Réessaie ou colle-le en texte.");
    } finally {
      setImportAnalyzing(false);
    }
  }

  function selectSport(s: string) {
    setSport(s);
    setWeaknesses([]); // les clés de faiblesses sont spécifiques au sport précédent, plus valides
    setSportDescription("");
    setCustomSport(null);
  }

  // Retourne le résultat (pas seulement un effet de bord setState) : handleGenerate() doit pouvoir
  // l'utiliser immédiatement après l'avoir attendu, sans dépendre d'un re-render pour lire
  // customSport à jour (setState est asynchrone/batché).
  async function analyzeSport(text?: string): Promise<CustomSportState> {
    const description = (text ?? sportDescription).trim();
    if (text !== undefined) { setSportDescription(text); setSport(""); }
    if (!description) { const r: CustomSportState = { status: "failed" }; setCustomSport(r); return r; }
    setAnalyzing(true);
    setWeaknesses([]);
    try {
      const res = await fetch("/api/sports/custom", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ description }),
      });
      const data = res.ok ? await res.json() : null;
      let result: CustomSportState;
      if (data?.matched) {
        result = { status: "matched", sportLabel: data.sportLabel };
      } else if (data?.exercises) {
        result = { status: "generated", sportLabel: data.sportLabel, exercises: data.exercises, weaknessOptions: data.weaknessOptions, weaknessMeta: data.weaknessMeta, sessionLabels: data.sessionLabels ?? undefined };
      } else {
        result = { status: "failed" };
      }
      setCustomSport(result);
      return result;
    } catch {
      const result: CustomSportState = { status: "failed" };
      setCustomSport(result);
      return result;
    } finally {
      setAnalyzing(false);
    }
  }

  function toggleWeakness(key: string) {
    setWeaknesses(prev =>
      prev.includes(key) ? prev.filter(k => k !== key) : prev.length >= 2 ? prev : [...prev, key]
    );
  }

  function toggleDay(d: string) {
    setDays(prev => prev.includes(d) ? prev.filter(x => x !== d) : [...prev, d]);
  }

  const canSubmit = focus && days.length > 0;

  // Sport libre reconnu ("matched", ex. "Aviron") : pas une des 8 cartes SPORT_META, donc aucune
  // ne s'allumait et les faiblesses retombaient sur le menu générique "Autre" — donnait l'impression
  // d'un bug (Gildas : "on croit à un bug"). guessSportChip() rattache visuellement au sport le plus
  // proche (Aviron → Endurance) pour éclairer la bonne carte ET récupérer un menu de faiblesses
  // pertinent, sans changer `sport` lui-même (la génération réelle repose sur sportLabel, déjà
  // exacte via getSportCategory() côté serveur).
  const matchedChip = customSport?.status === "matched" ? guessSportChip(customSport.sportLabel) : null;
  const activeWeaknessSport = sport ? weaknessKeyFor(sport) : matchedChip || "";

  async function handleGenerate() {
    if (!canSubmit) return;
    setLoading(true);
    try {
      // Analyse pliée dans l'action principale (2026-08-06, plus de CTA "Analyser mon sport →"
      // séparé — décision explicite de Gildas, même changement que l'onboarding). N'appelle l'API
      // que si un texte libre est présent ET pas déjà analysé pour ce texte (customSport déjà
      // résolu, cf. reset au onChange) ; un sport choisi via une des cartes ne déclenche jamais
      // Claude (déjà un curriculum connu).
      const resolvedCustomSport = sportDescription.trim() ? (customSport ?? await analyzeSport()) : null;
      // Sport libre analysé (matché ou généré) : utilise la description réelle plutôt que le
      // littéral "Autre" — un nom de programme plus parlant, et getSportCategory() la résout de
      // toute façon exactement pareil (déjà vérifié par /api/sports/custom).
      const effectiveSport = resolvedCustomSport?.status === "failed" || !resolvedCustomSport ? sport : resolvedCustomSport.sportLabel;
      const res = await fetch("/api/programs/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sport: effectiveSport, level: NEUTRAL_LEVEL, days, duration, focus, weaknesses,
          ...(resolvedCustomSport?.status === "generated" ? { customExercises: resolvedCustomSport.exercises, customWeaknessMeta: resolvedCustomSport.weaknessMeta, customSessionLabels: resolvedCustomSport.sessionLabels } : {}),
        }),
      });
      if (!res.ok) return;
      const { template } = await res.json();
      const meta: ProgramMeta = { sport: effectiveSport, level: NEUTRAL_LEVEL, focus: focus as ProgramFocus, days, duration, origin: "generated", objective: objective ?? undefined };
      onGenerate(template, meta);
    } finally {
      setLoading(false);
    }
  }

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
            {/* Illustration "Enregistre" de la frise (2026-09-14) — même composant réel que
                PricingPriming.tsx/DecisionStep.tsx (FrisePreviews.tsx). Sport réel de cet écran
                (state local `sport`, jamais un sport figé) : les exemples de séances changent
                déjà pendant la saisie si un sport avec un curriculum dédié est choisi. */}
            <div style={{ marginTop: 22 }}><PlanningPreview sport={sport || undefined} /></div>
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
        <div style={{ flex: 1, overflowY: "auto", padding: 28 }}>
        {/* Hero déplacé DANS la zone scrollable sur mobile (2026-09-08) — voir ProgramCreatePicker.tsx */}
        {wizardHero && !isMd && <div style={{ margin: "-28px -28px 20px" }}>{wizardHero}</div>}
        {/* Header — dépend du mode fixé par le picker "+ Nouveau", plus de bascule interne. "←"
            (retour au picker) même style que le "←" déjà utilisé par ProgramBuilderModal.tsx,
            distinct du "✕" (ferme tout, retour à la liste). */}
        <div style={{ display: "flex", alignItems: "center", gap: 4, justifyContent: "space-between", marginBottom: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <button onClick={onBack} aria-label="Retour" style={{ background: "none", border: "none", cursor: "pointer", color: CLR.muted, fontSize: FS["3xl"], padding: "4px 6px", borderRadius: RADIUS.chip, flexShrink: 0 }}>←</button>
            <div>
              <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, color: CLR.ink, letterSpacing: LS.tight }}>{importMode ? "Importer un programme" : "Créer un programme"}</div>
              <div style={{ fontSize: FS.sm, color: CLR.muted, marginTop: 2 }}>{importMode ? "Colle ton texte ou prends une photo — une semaine suffit, tu pourras la reconduire ensuite." : "Remplis les critères — généré en un clic"}</div>
            </div>
          </div>
          {!hideClose && <button onClick={close} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: CLR.muted, fontSize: FS["3xl"] }}>✕</button>}
        </div>
        {/* Venu de la fiche d'un objectif : un bandeau, pas de choix d'objectif dans le générateur (Gildas, 25/11 :
            « confus vs la faiblesse ») ; les points à travailler restent le réglage. */}
        {!importMode && objective && (
          <div style={{ marginBottom: 18, padding: "12px 14px", borderRadius: RADIUS.block, background: alpha(CLR.accent, 0.08), border: `1px solid ${alpha(CLR.accent, 0.3)}`, fontSize: FS.md, fontWeight: FW.bold, color: CLR.ink, lineHeight: 1.4 }}>
            🎯 Pour ton objectif : {METRIC_DISPLAY[objective.slice(7) as MetricKey]?.name ?? objective}
            <div style={{ fontSize: FS.sm, fontWeight: FW.semibold, color: CLR.text2, marginTop: 3 }}>Critères pré-remplis depuis ton objectif. Tu peux tout ajuster.</div>
          </div>
        )}

        {/* Plus de tabs (2026-08-29, même simplification que l'onboarding — voir OnboardingFlow.tsx,
            sport_2a) : un textarea toujours visible + un badge fichier à côté, texte et fichier
            mutuellement exclusifs (remplir l'un vide l'autre). Le header du drawer en mode import
            ("Importer un programme" / sous-titre) sert déjà de label pour cette section, pas besoin
            d'un label supplémentaire ici contrairement à l'onboarding (où le H1 de l'écran ne parle
            que du sport). */}
        {importMode && (
          <div>
            <textarea
              value={importText}
              onChange={e => {
                setImportText(e.target.value);
                setImportError(null);
                if (e.target.value.trim() && importPhotoFile) setImportPhotoFile(null);
              }}
              placeholder={"Lundi : Squat 5x5 @100kg, Leg press 3x10\nMercredi : Développé couché 5x5 @70kg\nVendredi : Soulevé de terre 3x5 @120kg\n..."}
              rows={9}
              style={{ width: "100%", boxSizing: "border-box", padding: "14px", borderRadius: RADIUS.block, border: "1.5px solid rgba(0,0,0,.12)", fontFamily: "inherit", fontSize: FS.md, lineHeight: 1.5, resize: "vertical", outline: "none" }}
            />
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 10 }}>
              <button
                onClick={() => importFileInputRef.current?.click()}
                style={{
                  display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", borderRadius: RADIUS.pill,
                  border: importPhotoFile ? `1.5px solid ${CLR.success}` : `1.5px solid ${alpha(CLR.accent, 0.4)}`,
                  background: "#fff", color: importPhotoFile ? CLR.success : CLR.accent,
                  fontFamily: "inherit", fontWeight: FW.bold, fontSize: FS.base, cursor: "pointer",
                }}
              >
                📷 {importPhotoFile ? importPhotoFile.name : "Importer un fichier"}
              </button>
              {importPhotoFile && (
                <button
                  onClick={() => setImportPhotoFile(null)}
                  style={{ background: "none", border: "none", color: CLR.muted, fontSize: FS.lg, cursor: "pointer", padding: 0 }}
                >
                  ✕
                </button>
              )}
              <input
                ref={importFileInputRef} type="file" accept="image/jpeg,image/png,image/webp,image/gif" style={{ display: "none" }}
                onChange={e => {
                  const f = e.target.files?.[0];
                  if (f) {
                    setImportPhotoFile(f);
                    setImportError(null);
                    if (importText.trim()) setImportText("");
                  }
                }}
              />
            </div>

            {importError && <p style={{ fontSize: FS.sm, color: CLR.danger, marginTop: 10 }}>{importError}</p>}
          </div>
        )}

        {!importMode && (
        <>
          {/* Sport — chips compactes comme le POC (icône inline, pas de carte haute), OU pill
              statique si l'appelant connaît déjà le sport (lockedSport). */}
          <Section label="🏋️ Sport">
            {lockedSport ? (
              <div style={{ fontFamily: FONT.mono, display: "inline-flex", alignItems: "center", gap: 6, background: CLR.page, border: "1.5px solid rgba(0,0,0,.10)", borderRadius: RADIUS.pill, padding: "8px 14px", fontSize: FS.base, fontWeight: FW.bold, color: CLR.ink }}>
                🏋️ {lockedSport}
              </div>
            ) : (
            <>
            <SportPicker
              value={sport}
              customLabel={customSport?.status === "matched" || customSport?.status === "generated" ? customSport.sportLabel : null}
              analyzing={analyzing}
              analysisFailed={customSport?.status === "failed" && !!sportDescription.trim()}
              onSelect={selectSport}
              onAnalyze={t => { analyzeSport(t); }}
            />
            </>
            )}
          </Section>

          {/* Faiblesses — biaise réellement la génération, voir generate/route.ts. Pour un sport
              libre "matched" (reconnu comme un curriculum existant sans correspondre à une des 8
              cartes), guessSportChip() rattache au menu de faiblesses le plus proche (ex. Aviron →
              Endurance) plutôt que de retomber sur le générique "Autre" — sinon la personnalisation
              reste invisible et fait croire à un bug (retour direct de Gildas). */}
          {(sport || sportDescription.trim()) && (
            <Section label="🎯 Points à travailler en priorité">
              <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 6 }}>
                {(customSport?.status === "generated" ? customSport.weaknessOptions : WEAKNESSES_BY_SPORT[activeWeaknessSport] ?? WEAKNESSES_BY_SPORT["Autre"]).map(w => (
                  <Pill key={w.key} active={weaknesses.includes(w.key)} onClick={() => toggleWeakness(w.key)}>{w.label}</Pill>
                ))}
              </div>
              <p style={{ fontSize: FS.xs, color: CLR.muted }}>Jusqu&apos;à 2 priorités — optionnel.</p>
            </Section>
          )}

          {/* Objectif du bloc */}
          <Section label="🎯 Objectif du bloc">
            <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>
              {FOCUS_META.map(f => (
                <FocusCard key={f.value} active={focus === f.value} icon={f.icon} label={f.label} onClick={() => setFocus(focus === f.value ? "" : f.value)} />
              ))}
            </div>
          </Section>

          {/* Jours */}
          <Section label={`📅 Jours d'entraînement`}>
            <div style={{ display: "flex", gap: 4, marginBottom: 8 }}>
              {WEEK_DAYS.map(d => (
                <button
                  key={d}
                  onClick={() => toggleDay(d)}
                  style={{
                    flex: 1, padding: "8px 0", borderRadius: RADIUS.control, cursor: "pointer",
                    border: days.includes(d) ? `2px solid ${CLR.accent}` : "2px solid rgba(0,0,0,0.08)",
                    background: days.includes(d) ? CLR.accent : "#fff",
                    color: days.includes(d) ? "#fff" : CLR.muted,
                    fontWeight: FW.heavy, fontSize: FS.xs,
                  }}
                >
                  {d}
                </button>
              ))}
            </div>
            <p style={{ fontSize: FS.xs, color: CLR.muted }}>{days.length} séance{days.length !== 1 ? "s" : ""} par semaine</p>
          </Section>

          {/* Durée */}
          <Section label="🗓 Durée du cycle">
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {DURATIONS.map(d => (
                <Pill key={d} active={duration === d} onClick={() => setDuration(d)}>{d} semaines</Pill>
              ))}
            </div>
          </Section>
        </>
        )}
        </div>

        {/* Actions — flex item non-scrollable, jamais recouvert par le contenu */}
        <div style={{
          flexShrink: 0,
          padding: "20px 28px 20px",
          background: "#fff",
          borderTop: "1px solid rgba(0,0,0,.08)",
        }}>
          <button
            onClick={importMode ? handleImportAnalyze : handleGenerate}
            disabled={importMode ? (!canSubmitImport || importAnalyzing) : (!canSubmit || loading)}
            style={{
              width: "100%", padding: "15px", borderRadius: RADIUS.block, border: "none",
              cursor: (importMode ? canSubmitImport && !importAnalyzing : canSubmit && !loading) ? "pointer" : "not-allowed",
              background: (importMode ? canSubmitImport && !importAnalyzing : canSubmit && !loading) ? GRAD.cta : CLR.line,
              color: (importMode ? canSubmitImport && !importAnalyzing : canSubmit && !loading) ? "#fff" : CLR.subtle,
              fontWeight: FW.black, fontSize: FS.lg, letterSpacing: LS.wide,
              boxShadow: (importMode ? canSubmitImport && !importAnalyzing : canSubmit && !loading) ? `0 6px 20px ${alpha(CLR.accent, 0.28)}` : "none",
            }}
          >
            {importMode ? (importAnalyzing ? "Analyse en cours…" : "Analyser mon programme →") : (loading ? "Génération…" : "Générer le programme →")}
          </button>
        </div>
      </div>
    </div>
  );
}

function Section({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div style={{ background: "#fff", borderRadius: RADIUS.block, padding: 20, marginBottom: 10, border: "1px solid rgba(0,0,0,0.08)" }}>
      <div style={{ fontSize: FS.sm, fontWeight: FW.black, marginBottom: 12, display: "flex", alignItems: "center", gap: 6, fontFamily: FONT.mono, textTransform: "uppercase", letterSpacing: LS.wide }}>
        {label}
      </div>
      {children}
    </div>
  );
}

function Pill({ active, onClick, title, children }: { active: boolean; onClick: () => void; title?: string; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      title={title}
      style={{
        padding: "7px 14px", borderRadius: RADIUS.card, cursor: "pointer",
        border: active ? `2px solid ${CLR.accent}` : "2px solid rgba(0,0,0,0.08)",
        background: active ? alpha(CLR.accent, 0.10) : "#fff",
        color: active ? CLR.accent : CLR.muted,
        fontWeight: FW.semibold, fontSize: FS.base,
      }}
    >
      {children}
    </button>
  );
}

function FocusCard({ active, icon, label, onClick }: { active: boolean; icon: string; label: string; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        display: "flex", alignItems: "center", gap: 10, textAlign: "left",
        padding: "12px 14px", borderRadius: RADIUS.block, cursor: "pointer",
        border: active ? `1.5px solid ${CLR.accent}` : "1px solid rgba(0,0,0,.10)",
        background: active ? alpha(CLR.accent, 0.05) : "#fff",
      }}
    >
      <span style={{ fontSize: FS["2xl"] }}>{icon}</span>
      <span style={{ fontFamily: FONT.mono, fontSize: FS.md, fontWeight: FW.bold, color: active ? CLR.accent : CLR.ink }}>{label}</span>
    </button>
  );
}
