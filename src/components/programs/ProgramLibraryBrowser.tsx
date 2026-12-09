"use client";

import { Skel } from "@/components/ui/Skeleton";
import { useEffect, useMemo, useState } from "react";
import type { ProgramTemplate, ProgramLevel, ProgramFocus } from "@/types";
import type { ProgramMeta } from "./ProgramCriteriaModal";
import { WIZARD_BANNER_H } from "@/components/paywall/UnsavedBanner";
import { PlanningPreview } from "@/components/paywall/FrisePreviews";
import { SPORT_CATEGORIES, EXTRA_CATEGORIES, OTHER_CATEGORY, guessSportChip, programSportEmoji } from "@/lib/sportCategories";
import { useBreakpoint } from "@/hooks/useBreakpoint";
import { useExitAnimation } from "@/hooks/useExitAnimation";
import { DARK_CARD_BG, CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

/* Bibliothèque publique, native (2026-09-04) — remplace le lien externe vers la page WordPress
   ("Utiliser un modèle" du picker de création, ProgramCreatePicker.tsx) : demande explicite de
   Gildas, "que ça passe à une step suivante avec la liste des programmes avec des filtres, comme ça
   c'est natif" plutôt qu'ouvrir un nouvel onglet. Même drawer/shell que ProgramCriteriaModal.tsx
   (heroOnLeft desktop, hideClose/onBack pour le wizard) — un seul composant réutilisé par
   ProgramLibraryPage.tsx (in-app) ET OnboardingFlow.tsx (wizard_picker), même principe que tous les
   autres pickers de ce chantier.

   Catégorisation (2026-09-04, suite) — retour de Gildas après un premier passage : "il manque des
   catégories de filtre" (28 des 66 programmes réels ne matchaient aucune des 8 SPORT_CATEGORIES de
   sport_2a, vérifié en base — Prevention/Reeducation ×8, concours physiques ×5, une quinzaine de
   sports individuels non couverts type Padel/Golf/Escalade/BMX...). `SPORT_CATEGORIES` reste
   inchangée (partagée avec sport_2a, qui pilote le vrai générateur — l'étendre là-bas impliquerait
   du contenu de curriculum réel, hors scope) : 3 catégories supplémentaires ajoutées ICI seulement,
   locales à ce composant, plus un repli générique ("Autres sports") — categoryFor() ne renvoie donc
   plus jamais `null`, chaque programme a toujours un chip auquel se rattacher. Un champ de recherche
   (nom + sport) complète les chips, plus rapide pour un programme précis noyé dans "Autres sports". */

export interface LibraryProgram {
  id: string;
  name: string;
  sport: string | null;
  level: ProgramLevel | null;
  focus: ProgramFocus | null;
  weeks_count: number;
  sessions_per_week: number;
  /* « Il sert » (P2, 24/11) : calculé côté serveur depuis le contenu (programServes.ts). */
  serves?: { metric: string; label: string; line: string; perWeek?: number }[];
  /* Absent de la liste (perf) : chargé à la demande par fetchLibraryTemplate. */
  template?: ProgramTemplate;
}

const templateCache = new Map<string, Promise<ProgramTemplate>>();
/** Contenu d'un modèle officiel (GET /api/programs/[id], public), mis en cache par session. */
export function fetchLibraryTemplate(id: string): Promise<ProgramTemplate> {
  let p = templateCache.get(id);
  if (!p) {
    p = fetch(`/api/programs/${id}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error("Modèle introuvable"))))
      .then((d: { template: ProgramTemplate }) => d.template);
    p.catch(() => templateCache.delete(id));
    templateCache.set(id, p);
  }
  return p;
}

const LEVEL_LABELS: Record<string, string> = {
  debutant: "Débutant", intermediaire: "Intermédiaire", avance: "Avancé", elite: "Élite",
};

// EXTRA_CATEGORIES/OTHER_CATEGORY vivent désormais dans sportCategories.ts (2026-09-07) —
// réutilisés aussi par programSportEmoji(), voir sa doc.

// Ne renvoie jamais null — repli sur OTHER_CATEGORY si rien ne matche, pour que chaque programme
// ait toujours un chip (voir doc en tête de fichier).
export function categoryFor(sport: string | null): { id: string; icon: string } {
  if (!sport) return OTHER_CATEGORY;
  const known = guessSportChip(sport);
  if (known) {
    const c = SPORT_CATEGORIES.find(x => x.id === known);
    if (c) return { id: c.id, icon: c.icon };
  }
  const extra = EXTRA_CATEGORIES.find(c => c.match.test(sport));
  return extra ?? OTHER_CATEGORY;
}

interface Props {
  onClose: () => void;
  onBack: () => void;
  hideClose?: boolean;
  wizardHero?: React.ReactNode;
  onSelect: (template: ProgramTemplate, meta: ProgramMeta, name: string) => void;
}

export default function ProgramLibraryBrowser({ onClose, onBack, hideClose, wizardHero, onSelect }: Props) {
  const { isMd } = useBreakpoint();
  const { close, exitClass } = useExitAnimation(onClose);
  const heroOnLeft = !!wizardHero && isMd;
  const [programs, setPrograms] = useState<LibraryProgram[] | null>(null);
  const [error, setError] = useState(false);
  const [filter, setFilter] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [linkCopied, setLinkCopied] = useState<Record<string, boolean>>({});

  /* Toujours ungated, y compris en sandbox : ces programmes sont déjà `is_public=true` en base
     (bibliothèque publique réelle, servie par la même route que /p/[id]) — l'URL existe déjà,
     copier le lien n'écrit rien nulle part. Différent du bouton de ProgramBuilderModal.tsx (le
     programme y est encore local, potentiellement jamais sauvegardé — celui-là reste gaté en
     sandbox, voir sa doc). */
  function copyLink(e: React.MouseEvent, id: string) {
    e.stopPropagation();
    navigator.clipboard.writeText(`${window.location.origin}/p/${id}`).catch(() => {});
    setLinkCopied(c => ({ ...c, [id]: true }));
    setTimeout(() => setLinkCopied(c => ({ ...c, [id]: false })), 2000);
  }

  useEffect(() => {
    let cancelled = false;
    fetch("/api/programs/library")
      .then(r => r.ok ? r.json() : Promise.reject())
      .then((d: { programs: LibraryProgram[] }) => { if (!cancelled) setPrograms(d.programs ?? []); })
      .catch(() => { if (!cancelled) { setPrograms([]); setError(true); } });
    return () => { cancelled = true; };
  }, []);

  // Un chip par catégorie réellement présente dans les données — jamais un filtre qui mènerait
  // systématiquement à une liste vide.
  const categoriesPresent = useMemo(() => {
    if (!programs) return [];
    const present = new Map<string, { id: string; icon: string }>();
    programs.forEach(p => { const c = categoryFor(p.sport); present.set(c.id, c); });
    const ordered = [...SPORT_CATEGORIES, ...EXTRA_CATEGORIES, OTHER_CATEGORY];
    return ordered.map(c => present.get(c.id)).filter((c): c is { id: string; icon: string } => !!c);
  }, [programs]);

  const filtered = useMemo(() => {
    if (!programs) return [];
    const q = query.trim().toLowerCase();
    return programs.filter(p => {
      if (filter && categoryFor(p.sport).id !== filter) return false;
      if (q && !p.name.toLowerCase().includes(q) && !(p.sport ?? "").toLowerCase().includes(q)) return false;
      return true;
    });
  }, [programs, filter, query]);

  async function selectProgram(p: LibraryProgram) {
    const template = p.template ?? await fetchLibraryTemplate(p.id).catch(() => null);
    if (!template) { setError(true); return; }
    const meta: ProgramMeta = {
      sport: p.sport ?? "",
      level: p.level ?? "intermediaire",
      focus: p.focus ?? "mixte",
      days: ["Lun", "Mer", "Ven"], // placeholder, non réutilisé après le chargement dans le builder — même convention que "Modifier" dans ProgramLibraryPage.tsx
      duration: p.weeks_count as ProgramMeta["duration"],
    };
    onSelect(template, meta, p.name);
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
                PricingPriming.tsx/DecisionStep.tsx (FrisePreviews.tsx). */}
            <div style={{ marginTop: 22 }}><PlanningPreview /></div>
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
          <div style={{ display: "flex", alignItems: "center", gap: 4, justifyContent: "space-between", marginBottom: 18 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button onClick={onBack} aria-label="Retour" style={{ background: "none", border: "none", cursor: "pointer", color: CLR.muted, fontSize: FS["3xl"], padding: "4px 6px", borderRadius: RADIUS.chip, flexShrink: 0 }}>←</button>
              <div>
                <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, color: CLR.ink, letterSpacing: LS.tight }}>Bibliothèque de programmes</div>
                <div style={{ fontSize: FS.sm, color: CLR.muted, marginTop: 2 }}>Choisis un programme existant comme point de départ</div>
              </div>
            </div>
            {!hideClose && <button onClick={close} style={{ background: "none", border: "none", cursor: "pointer", padding: 4, color: CLR.muted, fontSize: FS["3xl"] }}>✕</button>}
          </div>

          <input
            type="text" value={query} onChange={e => setQuery(e.target.value)}
            placeholder="Rechercher un sport ou un programme…"
            style={{ width: "100%", boxSizing: "border-box", background: CLR.surfaceAlt, border: "1px solid rgba(0,0,0,.10)", borderRadius: RADIUS.control, padding: "11px 14px", fontSize: FS.md, fontFamily: "inherit", outline: "none", marginBottom: 14 }}
          />

          {categoriesPresent.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 18 }}>
              <FilterChip label="Tous" selected={!filter} onClick={() => setFilter(null)} />
              {categoriesPresent.map(c => (
                <FilterChip key={c.id} label={`${c.icon} ${c.id}`} selected={filter === c.id} onClick={() => setFilter(f => f === c.id ? null : c.id)} />
              ))}
            </div>
          )}

          {programs === null ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>{[0, 1, 2, 3, 4].map(i => <Skel key={i} h={72} r={16} />)}</div>
          ) : error ? (
            <div style={{ textAlign: "center", padding: "60px 0", color: CLR.muted, fontSize: FS.base }}>
              Impossible de charger la bibliothèque. Réessaie dans un instant.
            </div>
          ) : filtered.length === 0 ? (
            <div style={{ textAlign: "center", padding: "60px 0", color: CLR.muted, fontSize: FS.base }}>Aucun programme ne correspond.</div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {filtered.map(p => {
                // Icône spécifique au programme (Rugby→🏉, Natation→🏊…), distincte de categoryFor()
                // qui reste au niveau large (regroupement des filtres, voir doc en tête de fichier).
                const icon = programSportEmoji(p.sport);
                return (
                  <div
                    key={p.id}
                    onClick={() => selectProgram(p)}
                    style={{
                      width: "100%", display: "flex", alignItems: "center", gap: 14,
                      padding: "16px", borderRadius: RADIUS.block, border: "1px solid rgba(0,0,0,.08)",
                      background: "#fff", boxShadow: "0 2px 10px rgba(0,0,0,.03)",
                      cursor: "pointer", textAlign: "left", boxSizing: "border-box" as const,
                    }}
                  >
                    <div style={{ width: 46, height: 46, borderRadius: RADIUS.control, background: CLR.page, display: "flex", alignItems: "center", justifyContent: "center", fontSize: FS["4xl"], flexShrink: 0 }}>
                      {icon}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: FS.lg, fontWeight: FW.heavy, color: CLR.ink, lineHeight: 1.25 }}>{p.name}</div>
                      <div style={{ fontSize: FS.sm, color: CLR.muted, marginTop: 2 }}>
                        {[p.sport, p.level ? LEVEL_LABELS[p.level] : null, `${p.weeks_count} semaines`, `${p.sessions_per_week}j/sem`].filter(Boolean).join(" · ")}
                      </div>
                    </div>
                    <button
                      onClick={e => copyLink(e, p.id)}
                      style={{
                        display: "flex", alignItems: "center", gap: 5, flexShrink: 0, whiteSpace: "nowrap",
                        padding: "7px 11px", borderRadius: RADIUS.control,
                        border: `1.5px solid ${linkCopied[p.id] ? CLR.accent : "rgba(0,0,0,.10)"}`,
                        background: linkCopied[p.id] ? alpha(CLR.accent, 0.06) : "#fff",
                        color: linkCopied[p.id] ? CLR.accent : CLR.muted, fontSize: FS.sm, fontWeight: FW.bold, cursor: "pointer",
                      }}
                    >
                      {linkCopied[p.id] ? "✓ Copié" : "🔗 Partager"}
                    </button>
                    <span style={{ color: CLR.faint, fontSize: FS.xl, flexShrink: 0 }}>›</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function FilterChip({ label, selected, onClick }: { label: string; selected: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: "7px 13px", borderRadius: RADIUS.pill, fontSize: FS.base, fontWeight: FW.bold, cursor: "pointer",
        border: selected ? `1.5px solid ${CLR.accent}` : "1.5px solid rgba(0,0,0,.10)",
        background: selected ? alpha(CLR.accent, 0.08) : "#fff",
        color: selected ? CLR.accent : CLR.text2,
      }}
    >
      {label}
    </button>
  );
}
