"use client";
/* Le soir et au repos (16/12/2026, brief « récup × charge ») : sous l'anneau « Pronostic demain », une phrase de conseil
   sans titre ni carte, une action principale (« ＋ Noter un comportement », à la place de Maintenir / Alléger), puis la
   carte blanche « Ce soir » : ce qui pèse ou aide déjà, et les gestes à faire avec « ＋ Fait ». Remplace le bloc
   « 🔮 Pronostic de récup » et sa règle de rythme (ForecastBlock / RecoveryRateRuler). Les mots du statut viennent de
   l'anneau (Fatigué / Frais / En forme) : un seul calcul. */
import type { Forecast } from "@/lib/forecast";
import type { RecupStatus } from "@/lib/recupRing";
import { CLR, FONT, FS, FW, LS, RADIUS } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";
import AddSessionDashed from "@/components/sessions/AddSessionDashed";

export type SessionFeel = "harder" | "easier" | "asplanned" | null;

const word = (delta: number, he: boolean) => (delta > 0 ? "aide" : delta <= -4 ? "freine fort" : delta > -1.5 ? "pèse peu" : he ? "freine sa récup" : "freine ta récup");

/* Wording du POC v2 (16/12) : l'état du jour, la séance s'il y en a eu une, puis les comportements. Sans « aujourd'hui » ni
   « matin » : l'anneau (point blanc) et le présent disent déjà le jour. Côté coach, tout à la 3e personne. */
/* 17/12 (Gildas) : ce bloc s'affiche dès la séance faite, parfois à midi. Plus de « soirée » ni de « ce soir » : on parle
   de ses comportements, et on ne leur prête le pronostic que s'il en a noté un qui aide. */
export function eveningAdvice(status: RecupStatus, feel: SessionFeel, rest: boolean, he = false, today?: RecupStatus | null, helped = false): string {
  const R = he ? "Sa récup" : "Ta récup", n = he ? "sa norme" : "ta norme";
  const day = today === "En forme" ? `${R} est au-dessus de ${n}` : today === "Frais" ? `${R} est à ${n}` : today === "Fatigué" ? `${R} est sous ${n}` : null;
  const S = he ? "Sa séance" : "Ta séance", s = he ? "sa séance" : "ta séance";
  const how = feel === "harder" ? "a été plus dure que prévu" : feel === "easier" ? "a été plus facile que prévu" : "s'est passée comme prévu";
  const lead = !rest ? (day ? `${day}, et ${s} ${how}. ` : `${S} ${how}. `)
    : day ? `${day} : ${today === "Fatigué" ? "ce repos tombe bien" : "ce repos l'entretient"}. `
    : (he ? "Son repos fait remonter sa récup. " : "Ton repos fait remonter ta récup. ");
  return lead + (status === "En forme"
    ? (helped ? (he ? "Ses comportements font le reste : pronostic en forme demain." : "Tes comportements font le reste : pronostic en forme demain.") : "Pronostic en forme demain.")
    : (he ? "D'ici demain, chaque bon comportement fait remonter sa récupération." : "D'ici demain, chaque bon comportement fait remonter ta récupération."));
}

const nudgeOf = (status: RecupStatus, he: boolean) => status === "En forme" ? "Rien à changer d'ici demain."
  : status === "Frais" ? (he ? "Frais demain. Un geste de plus pour qu'il soit en forme." : "Frais demain. Un geste de plus pour être en forme.")
  : (he ? "Encore sous sa norme demain : un geste ou deux peuvent changer ça." : "Encore sous ta norme demain : un geste ou deux peuvent changer ça.");

export default function EveningBlock({ forecast, status, feel, rest, onLog, onAddBoost, onRemoveLog, onAddSession, he = false, today = null, part = "both", flat = false, sessionLink }: {
  /** « advice » : la phrase sous l'anneau ; « card » : la carte « Ta récupération », à la place de la carte séance (feuille du bas). */
  part?: "advice" | "card" | "both";
  /** Dans la feuille du bas : pas d'ombre, comme TodaySessionCard. */
  flat?: boolean;
  /** Séance faite : lien qui rouvre ses séances (« WOD · faite › »). */
  sessionLink?: { label: string; onClick: () => void } | null;
  /** État de récup d'aujourd'hui (anneau du jour) : la phrase commence par lui. */
  today?: RecupStatus | null;
  /** Jour de repos, avant la soirée : « Tu t'entraînes quand même ? Ajouter une séance ». */
  onAddSession?: () => void;
  forecast: Forecast;
  status: RecupStatus;
  feel: SessionFeel;
  rest: boolean;
  /** Ouvre la feuille « Noter un comportement ». Absent (coach) : pas de bouton. */
  onLog?: () => void;
  onAddBoost?: (key: string, el: HTMLElement) => void;
  onRemoveLog?: (id: string) => void;
  he?: boolean;
}) {
  const boosts = forecast.boosts.slice(0, 2);
  const row: React.CSSProperties = { display: "flex", alignItems: "center", gap: 10, minHeight: 48, borderTop: `1px solid ${CLR.line}` };
  const advice = <div style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.88)", textAlign: "center", textWrap: "balance" }}>{eveningAdvice(status, feel, rest, he, today, forecast.causes.some(c => c.delta > 0))}</div>;
  if (part === "advice") return advice;
  /* L'alter ego de la carte séance (TodaySessionCard) : même cadre, même titre, mêmes marges. */
  const card = (
    <div style={{ background: "#fff", color: CLR.ink, borderRadius: RADIUS.card, overflow: "hidden", boxShadow: flat ? "none" : "0 10px 28px rgba(0,0,0,0.06)", marginTop: part === "both" ? 16 : 0, textAlign: "left" }}>
      <div style={{ padding: "22px 22px 12px" }}>
        <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.heavy, color: CLR.ink, lineHeight: 1.15, letterSpacing: LS.tight }}>{he ? "Sa récupération" : "Ta récupération"}</div>
        <div data-sheet-peek style={{ marginTop: 6, fontSize: FS.md, fontWeight: FW.semibold, lineHeight: 1.4, color: CLR.muted }}>{nudgeOf(status, he)}</div>
        {sessionLink && (
          <button type="button" onClick={sessionLink.onClick} style={{ marginTop: 6, padding: 0, border: "none", background: "none", cursor: "pointer", fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.semibold, color: CLR.muted }}>{sessionLink.label} ›</button>
        )}
      </div>
      <div style={{ padding: "0 22px 20px" }}>
        {/* Comme « Séance dure · freine ta récup » (POC) : le repos dit pourquoi le pronostic remonte. */}
        {rest && (
          <div style={row}>
            <span aria-hidden style={{ fontSize: FS.lg, width: 22, textAlign: "center" }}>🛌</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: FS.md, fontWeight: FW.bold }}>Jour de repos</span>
            <span style={{ fontSize: FS.sm, fontWeight: FW.heavy, color: CLR.success }}>{he ? "aide sa récup" : "aide ta récup"}</span>
          </div>
        )}
        {forecast.causes.map(c => (
          <div key={c.key} style={row}>
            <span aria-hidden style={{ fontSize: FS.lg, width: 22, textAlign: "center" }}>{c.emoji}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: FS.md, fontWeight: FW.bold }}>
              {c.label}{c.detail && <span style={{ fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold, color: CLR.muted }}> · {c.detail}</span>}{c.at && <span style={{ fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold, color: CLR.muted }}> · {new Date(c.at).toTimeString().slice(0, 5)}</span>}
            </span>
            <span style={{ fontSize: FS.sm, fontWeight: FW.heavy, color: c.delta > 0 ? CLR.success : CLR.accent }}>{word(c.delta, he)}</span>
            {c.logId && onRemoveLog && (
              <button type="button" onClick={() => onRemoveLog(c.logId!)} aria-label={`Retirer ${c.label}`}
                style={{ width: 28, height: 28, border: "none", borderRadius: "50%", background: CLR.page, color: CLR.ink, fontSize: FS.xs, cursor: "pointer" }}>✕</button>
            )}
          </div>
        ))}
        {onAddBoost && boosts.map(b => (
          <div key={b.key} style={row}>
            <span aria-hidden style={{ fontSize: FS.lg, width: 22, textAlign: "center" }}>{b.emoji}</span>
            <span style={{ flex: 1, minWidth: 0, fontSize: FS.md, fontWeight: FW.bold }}>{b.label}</span>
            <button type="button" onClick={e => onAddBoost(b.key, e.currentTarget)} aria-label={`${b.label} : fait`} className="tpc-press"
              style={{ height: 34, padding: "0 14px", borderRadius: RADIUS.pill, border: "none", background: CLR.ink, color: "#fff", fontFamily: "inherit", fontSize: FS.base, fontWeight: FW.heavy, cursor: "pointer" }}>
              ＋ Fait
            </button>
          </div>
        ))}
        {/* Les actions dans la carte (16/12, Gildas) : noter un comportement, puis le CTA du Planning les jours de repos. */}
        {onLog && (
          <button type="button" onClick={onLog} className="tpc-press" style={{ ...buttonStyle("primary", "md", { full: true }), marginTop: 12 }}>
            ＋ Noter un comportement
          </button>
        )}
        {onAddSession && <AddSessionDashed onClick={onAddSession} style={{ marginTop: 8 }} />}
      </div>
    </div>
  );
  if (part === "card") return card;
  return <div>{advice}{card}</div>;
}
