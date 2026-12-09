import { pressable } from "@/lib/pressable";
import type { SessionTemplate, WeekTemplate } from "@/types";
import SessionRing from "@/components/calendar/SessionRing";
import { ExerciseLineView, ExerciseLinesBox, SessionSynthesis, exerciseViews, type ExerciseLineViewData } from "@/components/sessions/ExerciseLineView";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

const DAYS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];

/* Charge de semaine partagée (07/12/2026) : somme des difficultés, plus la moyenne. */
export { templateWeekLoad, weekLoadColor } from "@/lib/weekLoad";

export function SessionTemplateCard({ session, onClick, dragHandleProps, cardRef, cardStyle, renderExerciseLine, badgeOverride, gaugeOverride, gaugeSlot, concealed, adjustPct }: {
  session: SessionTemplate;
  onClick?: () => void;
  dragHandleProps?: Record<string, unknown>;
  cardRef?: (el: HTMLDivElement | null) => void;
  cardStyle?: React.CSSProperties;
  renderExerciseLine?: (line: string, index: number, view: ExerciseLineViewData) => React.ReactNode;
  /* Ajustement en aperçu (simulateur, Dupliquer…) : lignes en diff + synthèse sous le titre. */
  adjustPct?: number | null;
  /* Aperçu autorégulation sur /p/[id] (2026-09) — remplace le badge "Prévu" fixe par la reco
     ("+10%"/"−20%") quand une suggestion est active pour cette séance. Additif, aucun autre
     appelant ne le passe (`Prévu` reste le comportement par défaut, inchangé). */
  badgeOverride?: { label: string; bg: string; color: string };
  /* Idem pour la jauge : affiche la difficulté ajustée (adjustDifficulty()) plutôt que
     session.target_difficulty brut, sans jamais muter la séance elle-même. */
  gaugeOverride?: number;
  /* Remplace entièrement DiffGauge par une jauge fournie par l'appelant — sur /p/[id], la
     DecisionGauge en lecture seule, qui montre la ZONE de RPE conseillée (2 entiers, zoneRange())
     et le repère de la difficulté prévue, là où DiffGauge ne sait afficher qu'une valeur unique.
     Additif : absent = DiffGauge, comportement 100% inchangé pour le program builder. */
  gaugeSlot?: React.ReactNode;
  /* Séance pas encore dévoilée (programmes ThePerfClub, J+7, 2026-10-05) : nom, badge et jauge
     restent visibles, les exercices sont floutés et la carte ne s'ouvre pas. Valeur = libellé de
     dévoilement (« Se dévoile le jeu. 15 oct. »). */
  concealed?: string | null;
}) {
  const exercises = session.notes ? session.notes.split("\n").filter(Boolean) : [];
  const views = exerciseViews(exercises, adjustPct);
  const gaugeValue = gaugeOverride ?? session.target_difficulty ?? null;
  return (
    <div {...pressable(concealed ? null : onClick)} ref={cardRef} onClick={concealed ? undefined : onClick} style={{
      cursor: onClick && !concealed ? "pointer" : "default",
      border: `1px solid ${alpha(CLR.accent, 0.16)}`, background: "#fff", borderRadius: RADIUS.block,
      padding: "10px 11px", boxShadow: "0 2px 10px rgba(0,0,0,0.045)",
      transition: "transform .2s ease, box-shadow .2s ease",
      ...cardStyle,
    }}>
      <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 5, marginBottom: 8 }}>
        {dragHandleProps && !concealed && (
          <span
            {...dragHandleProps}
            onClick={e => e.stopPropagation()}
            title="Glisser vers un autre jour"
            style={{ cursor: "grab", touchAction: "none", color: CLR.faint, fontSize: FS.sm, flexShrink: 0, marginTop: 2, userSelect: "none" as const, lineHeight: 1 }}
          >⠿</span>
        )}
        <div style={{ fontSize: FS.base, fontWeight: FW.heavy, lineHeight: 1.25, color: CLR.ink, letterSpacing: LS.tighter, wordBreak: "break-word", flex: 1 }}>
          {session.name}
        </div>
        {badgeOverride && (
          <span style={{ fontFamily: FONT.mono, fontSize: FS["3xs"], fontWeight: FW.bold, padding: "3px 7px", borderRadius: RADIUS.pill, whiteSpace: "nowrap", flexShrink: 0, background: badgeOverride.bg ?? alpha(CLR.accent, 0.10), color: badgeOverride.color ?? CLR.accent }}>
            {badgeOverride.label}
          </span>
        )}
        {/* Même anneau que le Planning (06/11, Gildas : « les mêmes composants ») : la charge prévue, libellé au centre.
            Remplace la barre horizontale et la pastille « Prévu ». */}
        {!gaugeSlot && gaugeValue ? <SessionRing session={{ date: "9999-12-31", done: false, target_difficulty: gaugeValue }} today="" size={64} dark /> : null}
      </div>
      {!concealed && <SessionSynthesis notes={session.notes} adjustPct={adjustPct} compact style={{ marginBottom: 8 }} />}
      {gaugeSlot ?? null}
      {concealed ? (
        <div style={{ marginTop: 7 }}>
          {exercises.length > 0 && (
            <div aria-hidden style={{ filter: "blur(4px)", userSelect: "none", pointerEvents: "none" }}>
              <ExerciseLinesBox lines={exercises} />
            </div>
          )}
          <div style={{ marginTop: 7, fontSize: FS.xs, fontWeight: FW.bold, color: CLR.muted }}>🔒 {concealed}</div>
        </div>
      ) : exercises.length > 0 && (
        <div style={{ marginTop: 7, borderRadius: RADIUS.control, overflow: "hidden", background: CLR.surfaceAlt, border: "1px solid rgba(0,0,0,.07)" }}>
          {exercises.map((ex, i) => renderExerciseLine ? (
            <div key={i}>{renderExerciseLine(ex, i, views[i])}</div>
          ) : (
            <div key={i} data-ex-idx={i} data-ex-changed={views[i].original !== undefined && views[i].original !== views[i].text ? "1" : undefined} style={{ padding: "6px 9px", borderTop: i > 0 ? "1px solid rgba(0,0,0,.07)" : "none", background: "#fff" }}>
              <ExerciseLineView text={views[i].text} original={views[i].original} ctx={views[i].ctx} adjusting={views[i].adjusting} compact />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
