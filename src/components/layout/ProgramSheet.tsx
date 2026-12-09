"use client";

import { useEffect, useState } from "react";
import { format } from "date-fns";
import { fr } from "date-fns/locale";
import { createClient } from "@/lib/supabase/client";
import { refreshActivityStatus, type ActivitySubject } from "@/lib/activityStatus";
import ProgramLibraryPage from "@/components/programs/ProgramLibraryPage";
import type { CoachAthlete } from "@/types";
import type { ProgramSheetRequest } from "@/lib/programSheet";
import { CLR, FS, FW, LS, FONT } from "@/lib/theme";

/* Feuille du bandeau (P4, 29/11/2026) : comme la feuille « Ta destination » porte tes objectifs puis tous
   les tests, celle-ci porte la semaine, les programmes (les cartes de la page Programmes, celui en cours
   en premier) puis toute la bibliothèque. La fiche d'un modèle, le générateur et l'éditeur s'ouvrent en
   plein écran par-dessus. `top` : ce qui s'active d'abord (semaine libre, ou liste du groupe côté coach).
   Coach (POC JXgk v63) : un sportif = sa feuille, coché d'office dans « Assigner » ; Groupe = « Ton groupe ». */

const INK = CLR.ink, MUTED = CLR.muted;
const dlabel = (d: string) => format(new Date(`${d}T12:00:00`), "EEE d", { locale: fr });

const sheetCache: { me: { id: string; sport: string | null } | null; athletes: CoachAthlete[] } = { me: null, athletes: [] };

export default function ProgramSheet({ role, subject, team, top, head, sandbox = false, req, bare = false }: {
  /** Remplace le titre de la feuille (aperçu du programme ou des séances, 07/12/2026). */
  head?: React.ReactNode;
  /** Feuille posée sur le Planning (coach) : son en-tête dit déjà qui, pas de titre ni de lien « Planning ». */
  bare?: boolean;
  /** Demande d'un ancien lien /programmes : programme ciblé, modèle, générateur prérempli, création. */
  req?: ProgramSheetRequest;
  role: "athlete" | "coach";
  /** Sportif affiché (le sportif lui-même, ou celui sélectionné par le coach). null = vue Groupe. */
  subject: ActivitySubject | null;
  team?: { active: number; total: number };
  onGo: (action: string, path: string) => void;
  top?: React.ReactNode;
  /** Démo non connectée : la bibliothèque de démo, sans compte. */
  sandbox?: boolean;
}) {
  const coach = role === "coach";
  /* Gardés d'une ouverture à l'autre (01/12/2026, feuille qui clignotait) : la feuille s'affiche tout de suite
     avec les dernières valeurs connues, la relecture se fait derrière. */
  const [me, setMe] = useState<{ id: string; sport: string | null } | null>(sheetCache.me);
  const [athletes, setAthletes] = useState<CoachAthlete[]>(coach ? sheetCache.athletes : []);
  const prog = subject ? subject.program ?? subject.periodProgram : null;
  const first = subject?.name.split(" ")[0] ?? "";

  useEffect(() => {
    let off = false;
    (async () => {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || off) return;
      const [p, a] = await Promise.all([
        supabase.from("profiles").select("sport").eq("user_id", user.id).maybeSingle(),
        coach ? supabase.from("coach_athletes").select("*").eq("coach_id", user.id).order("created_at") : Promise.resolve({ data: [], error: null }),
      ]);
      if (off) return;
      if (a.error) console.error("[feuille programme] sportifs", a.error.message);
      const list = (a.data ?? []) as CoachAthlete[];
      const meNow = { id: user.id, sport: p.error ? null : (p.data?.sport as string | null) ?? null };
      if (coach && !a.error) sheetCache.athletes = list;
      sheetCache.me = meNow;
      setAthletes(list);
      setMe(prev => prev && prev.id === meNow.id && prev.sport === meNow.sport ? prev : meNow);
    })();
    return () => { off = true; };
  }, [coach]);

  const title = !subject ? "Ton groupe"
    : prog ? (coach ? `${first} · ${prog.name}` : prog.name)
    : coach ? `${first} · séances libres` : "Ton entraînement";
  const week = subject
    ? `${subject.weekTotal > 0 ? `${subject.weekDone} faite${subject.weekDone > 1 ? "s" : ""} sur ${subject.weekTotal} cette semaine` : "Rien de prévu cette semaine"}${subject.next ? ` · prochaine : ${dlabel(subject.next.date)}, ${subject.next.name}` : ""}`
    : team ? (team.total ? `${team.active} sportif${team.active > 1 ? "s" : ""} sur ${team.total} avec une séance prévue` : "Aucun sportif pour l'instant") : "";

  return (
    <>
      {!bare && head && <div style={{ marginBottom: 14 }}>{head}</div>}
      {!bare && !head && <div style={{ display: "flex", alignItems: "flex-start", gap: 12, marginBottom: 18, paddingRight: 40 /* la croix de la feuille */ }}>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, color: INK, letterSpacing: LS.tight }}>{title}</div>
          <div style={{ fontSize: FS.base, color: MUTED, marginTop: 3 }}>
            {subject?.program && <span style={{ color: CLR.success, fontWeight: FW.bold }}>● S{subject.program.week} sur {subject.program.weeks} · </span>}
            {week}
          </div>
        </div>
      </div>}

      {top && <div style={{ marginBottom: 28 }}>{top}</div>}

      {sandbox ? (
        <ProgramLibraryPage embedded sandboxMode athletes={[]} selfUserId={coach ? undefined : "sandbox"} isActive onClose={() => {}} />
      ) : me ? (
        <ProgramLibraryPage
          embedded athletes={coach ? athletes : []} selfUserId={coach ? undefined : me.id} isActive userSport={me.sport}
          focusProgramId={req?.focus ?? subject?.program?.id}
          editFocused={!!req?.modifier}
          openTemplateId={req?.modele}
          objectivePrefill={req?.objectif ? { objective: req.objectif, weeks: req.semaines } : undefined}
          initialStep={req?.step}
          preselectAthleteIds={coach && subject ? [subject.id] : undefined}
          onChanged={() => { refreshActivityStatus().catch(() => {}); }}
          onClose={() => {}}
        />
      ) : null}
    </>
  );
}
