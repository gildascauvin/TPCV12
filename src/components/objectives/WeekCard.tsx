"use client";
/* Bas de l'onglet Progression (16/12/2026, brief « récup × charge ») : Ta phase sans carte, tuiles Récup / Charge, bilan de la semaine. Ancien en-tête : (15/12/2026, POC « Récupération × trajectoire » écran 6) : remplace « Pour rester sur
   ta trajectoire » côté sportif. Tout vient des calculs de l'app, rien de recalculé ici :
   - la Phase (computeTrainingPhase, celle qui était au dos de la carte de l'Accueil) ;
   - les 7 derniers jours : séances faites, dans ta zone, points forme ;
   - ce qui a fait bouger ta courbe, en mots : les sorties de route et les bons points de la courbe elle-même
     (prog.drops / prog.goods, mêmes groupes que les bulles du graphique) ;
   - le bilan complet. */
import { useMemo } from "react";
import { computeTrainingPhase } from "@/lib/decisionCard";
import { computeWellnessBaselineAt, wellnessSignal } from "@/lib/wellnessBaseline";
import { GROUPS, GOOD, say, addDaysIso, type Progression } from "@/lib/progressionCurve";
import { mondayOf } from "@/lib/bilan";
import { aggregateFor } from "@/lib/metricCards";
import { ScoreRing } from "@/components/wellness/PointFormeRing";
type StatsKind = "recup" | "charge";
import type { ConseilsData } from "@/lib/conseilsData";
import type { Session, WellnessDaily } from "@/types";
import { FS, FW, RADIUS, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

type WeekSession = Pick<Session, "date" | "done" | "rpe" | "duration"> & { target_difficulty?: number | null };

const LOAD_GRPS = new Set(["harder", "kept_alert"]);
const MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const weekLabel = (monday: string) => {
  const a = new Date(monday + "T12:00:00"), b = new Date(a); b.setDate(b.getDate() + 6);
  return a.getMonth() === b.getMonth() ? `Semaine du ${a.getDate()} au ${b.getDate()} ${MONTHS[b.getMonth()]}` : `Semaine du ${a.getDate()} ${MONTHS[a.getMonth()]} au ${b.getDate()} ${MONTHS[b.getMonth()]}`;
};

export default function WeekCard({ prog, sessions, wellness, onOpenBilan, onOpenStats, data = null, he = false, who }: {
  /** Statuts des tuiles (énergie, charge, ACWR) : les mêmes données que les feuilles. */
  data?: ConseilsData | null;
  /** Tap sur une tuile : la feuille Récup ou Charge. Absent : tuiles en lecture seule. */
  onOpenStats?: (k: StatsKind) => void;
  /** Vu par le coach (15/12, parité) : « Sa phase », « sa courbe ». */
  he?: boolean;
  /** Prénom du sportif pour le texte de phase côté coach. */
  who?: string;
  prog: Progression;
  sessions: WeekSession[];
  wellness: WellnessDaily[];
  onOpenBilan?: (monday: string) => void;
}) {
  const today = prog.today;

  const phase = useMemo(() => {
    const todayRow = wellness.find(w => w.date === today && w.bedtime != null) ?? null;
    const history = wellness.filter(w => w.date < today && w.bedtime != null);
    const todays = sessions.filter(s => s.date === today);
    return computeTrainingPhase({
      sessions: sessions as Session[], perspective: he ? "coach" : "athlete", subject: he ? who : undefined,
      wellnessFilledToday: !!todayRow, wellnessScore: todayRow ? wellnessSignal(todayRow) : null,
      baseline: todayRow ? computeWellnessBaselineAt(history, todayRow) : null,
      plannedDifficulty: todays.find(s => !s.done)?.target_difficulty ?? null,
    }, todays.some(s => s.done) ? "done" : todays.length ? "planned" : "rest");
  }, [sessions, wellness, today, he, who]);
  /* La phrase dit d'où vient le retard du titre (16/12, Gildas : « c'est la fitness et la récup qui créent ou pas le
     retard ») : les deux parts de prog.split (leur somme = le titre), la plus lourde d'abord, et ce qui la corrige.
     Sans retard, la phase de l'Accueil (computeTrainingPhase). Jamais « rien à changer » sous un retard. */
  /* La cause qui revient le plus sur 30 jours de chaque côté (récup ou charge), nommée dans la phrase du retard (18/12, Gildas :
     plus de « Surtout X » sous les tuiles, la tuile ne garde que sa jauge). */
  const from30 = addDaysIso(today, -29);
  const drops30 = prog.drops.filter(d => d.date >= from30 && d.date <= today);
  const rDrops = drops30.filter(d => !LOAD_GRPS.has(d.grp));
  const topCause = (xs: typeof drops30) => {
    const by = new Map<string, number>(); xs.forEach(x => by.set(x.grp, (by.get(x.grp) ?? 0) + 1));
    const best = Array.from(by.entries()).sort((a, b) => b[1] - a[1])[0];
    return best && (GROUPS[best[0]] ?? GOOD[best[0]]) ? say(best[0], best[1]) : null;
  };
  /* Seulement un comportement : « N jours sous ta norme » redirait « ton retard vient de ta récup » (18/12, Gildas). */
  const rCause = topCause(rDrops.filter(d => d.grp !== "recovery"));
  const month = (x: string | null) => (x ? ` Ce mois-ci, ${x}.` : "");
  /* Côté charge (18/12, Gildas) : « plus dure que conseillé » et « alerte maintenue » n'expliquent pas une charge utile trop basse.
     La vraie cause qu'on sait compter : les séances faites face à son rythme (prog.perWeek = le rythme fixé à l'inscription, sinon
     sa moyenne), sur 28 jours ou depuis son début s'il est plus récent, dès 7 jours. Sinon rien : la phrase suffit. */
  const winStart = prog.start > addDaysIso(today, -27) ? prog.start : addDaysIso(today, -27);
  const winDays = Math.round((Date.parse(today) - Date.parse(winStart)) / 864e5) + 1;
  const doneN = sessions.filter(x => x.done && x.date >= winStart && x.date <= today).length;
  const shortN = winDays >= 7 ? Math.round((prog.perWeek * winDays) / 7) - doneN : 0;
  const chargeWhy = shortN >= 1
    ? ` ${winDays >= 28 ? "Ce mois-ci" : he ? "Depuis son début" : "Depuis ton début"}, ${shortN === 1 ? "une séance" : `${shortN <= 10 ? ["", "", "deux", "trois", "quatre", "cinq", "six", "sept", "huit", "neuf", "dix"][shortN] : shortN} séances`} de moins que ${he ? "son" : "ton"} rythme.`
    : "";
  const lagN = prog.status === "late" || prog.status === "slight" ? Math.max(1, Math.round(prog.lagDays)) : 0;
  const phaseText = (() => {
    /* 17/12 (Gildas) : la phase devant la phrase (« Supercompensation : … ») quand elle ne contredit pas le retard. */
    const named = (ok: boolean, t: string) => (ok && phase.title ? `${phase.title} : ${t.charAt(0).toLowerCase()}${t.slice(1)}` : t);
    if (!lagN) return phase.text ? named(true, phase.text) : phase.text;
    const r = prog.split.recup, c = prog.split.charge, recupFirst = r >= c;
    const bit = recupFirst ? c >= 0.5 : r >= 0.5;
    /* Retard surtout récup : cohérent avec une phase en alerte (accumulation, fatigue, récupération insuffisante).
       Surtout charge (fitness qui baisse) : cohérent avec une phase de récupération ou stable, pas avec accumulation. */
    const CHARGE_OK = ["Récupération", "Récupération légère", "Supercompensation", "Stable"];
    if (recupFirst) return named(phase.severity !== "good", he
      /* Une cause nommée remplace le conseil générique (18/12, Gildas : phrase trop longue). */
      ? `Son retard vient surtout de sa récup${bit ? ", un peu de sa charge" : ""}.${rCause ? month(rCause) : " Sa récupération compte, et sa séance s'allège les jours où il est sous sa norme."}`
      : `Ton retard vient surtout de ta récup${bit ? ", un peu de ta charge" : ""}.${rCause ? month(rCause) : " Soigne ta récupération et allège ta séance les jours où tu es sous ta norme."}`);
    return named(!!phase.title && CHARGE_OK.includes(phase.title), he
      ? `Son retard vient surtout de sa charge${bit ? ", un peu de sa récup" : ""} : moins de charge utile que d'habitude.${chargeWhy || " Chaque séance pleine dans sa zone en rattrape un jour."}`
      : `Ton retard vient surtout de ta charge${bit ? ", un peu de ta récup" : ""} : moins de charge utile que d'habitude.${chargeWhy || " Chaque séance pleine dans ta zone en rattrape un jour."}`);
  })();


  /* Statuts du jour choisi, mêmes calculs que les feuilles (statsSheet.ts). */
  const ts = data?.timeSeries ?? [];
  const gi = ts.findIndex(p => p.date === today), g = gi >= 0 ? gi : ts.length - 1;
  const energy = g >= 0 ? ts[g]?.recovery ?? null : null;
  /* Statuts de prod : ceux des onglets Récupération / Charge (aggregateFor, mêmes bandes et couleurs). */
  const rAgg = data ? aggregateFor("recup", data) : null, cAgg = data ? aggregateFor("charge", data) : null;
  /* Onglet Progression (16/12, Gildas) : la jauge de prod des onglets Récupération / Charge à la place des mini-courbes,
     pour ne garder qu'un graphique visible (la courbe de progression). */
  const gauge = (agg: typeof rAgg, group: "recup" | "charge") => agg
    ? <span style={{ display: "block", paddingTop: 18 }}><ScoreRing key={`${group}-${Math.round(agg.pos * 100)}`} palette={group} fill={Math.round(agg.pos * 100)} big={Math.round(agg.pos * 100)} unit="/100" zone={agg.band.label} width={130} compact /></span>
    : null;

  /* Tuiles (16/12, Gildas) : la jauge, son nom dessous, puis le texte, tout centré. Plus de jours de retard. */
  const tile = (k: StatsKind, label: string, spark: React.ReactNode, line: React.ReactNode, link: string) => (
    <button key={k} type="button" onClick={onOpenStats ? () => onOpenStats(k) : undefined} disabled={!onOpenStats} className={onOpenStats ? "tpc-press" : undefined}
      aria-label={label}
      style={{ textAlign: "center", padding: 14, borderRadius: RADIUS.card, border: "none", color: "#fff", background: "rgba(255,255,255,.045)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.08)", cursor: onOpenStats ? "pointer" : "default", fontFamily: "inherit", minWidth: 0 }}>
      {spark}
      <span style={{ display: "block", marginTop: 4, fontSize: FS.lg, fontWeight: FW.heavy }}>{label}</span>
      {line && <span style={{ display: "block", marginTop: 4, fontSize: FS.sm, fontWeight: FW.semibold, lineHeight: 1.35, color: "rgba(255,255,255,.7)", textWrap: "balance" }}>{line}</span>}
      {onOpenStats && <span style={{ ...TYPE.eyebrowSm, display: "block", marginTop: 8, color: "rgba(255,255,255,.5)" }}>{link} ›</span>}
    </button>
  );
  return (
    <div style={{ width: "100%", boxSizing: "border-box", margin: "8px 0 0", color: "#fff", textAlign: "left" }}>
      {/* Pendant du conseil de l'Accueil (16/12, Gildas) : la phrase seule, centrée, puis le bilan de la semaine en CTA
          principal comme les autres pages. Plus de « Ta phase » ni de titre : la phrase dit déjà où on en est. */}
      <div style={{ padding: "0 4px", textAlign: "center" }}>
        {phaseText && <div style={{ fontSize: FS.lg, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.88)", textWrap: "balance" }}>{phaseText}</div>}
        {onOpenBilan && (
          <div style={{ display: "flex", justifyContent: "center", marginTop: 12 }}>
            <button type="button" onClick={() => onOpenBilan(mondayOf(today))} className="tpc-press"
              aria-label={`${he ? "Son" : "Ton"} bilan de la semaine, ${weekLabel(mondayOf(today))}`}
              style={{ ...buttonStyle("primary", "md", { full: true }), maxWidth: 320 }}>
              {he ? "Son bilan de la semaine" : "Ton bilan de la semaine"} →
            </button>
          </div>
        )}
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8, marginTop: 14 }}>
        {tile("recup", "Récup",
          gauge(rAgg, "recup"),
          rAgg ? null : energy == null ? "Pas de point forme ce jour-là" : null,
          "Point forme · comportements")}
        {tile("charge", "Charge",
          gauge(cAgg, "charge"),
          cAgg ? null : "Pas assez d'historique",
          "Forme · charge · zones")}
      </div>

    </div>
  );
}
