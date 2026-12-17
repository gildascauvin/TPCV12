"use client";
/* « 🔮 Pronostic » (15/12/2026, ex « Pour demain », POC « Récupération × trajectoire » écran 6) : la 2e partie de la carte du conseil une fois
   la journée d'entraînement finie (séances faites, ou jour sans séance). Demain en tendance, le retard sur ta
   progression, ce qui pèse ou aide (✕ sur ce que tu as noté), le geste du soir, la découverte. Une seule couleur : la
   flèche de tendance, toujours doublée par le mot. */
import { causeWeight, forecastHeadlineShort, rateLabel, type Forecast } from "@/lib/forecast";
import { CLR, FONT, FS, FW, RADIUS, TYPE, LS } from "@/lib/theme";

const hhmm = (iso: string) => new Date(iso).toTimeString().slice(0, 5);

export default function ForecastBlock({ forecast, first = false, discovery, onRemoveLog, onAddBoost, onSeeTomorrow, he = false }: {
  /** Ouvre la date de demain, où l'anneau montre la zone pronostiquée (16/12). */
  onSeeTomorrow?: () => void;
  /** Rien au-dessus dans la carte (16/12 : la phrase sur la séance faite est retirée, l'anneau la montre). */
  first?: boolean;
  /** Vu par le coach : « sa progression », « Il reste dans les temps. ». */
  he?: boolean;
  /** Noter tout de suite un comportement qui aide (même écriture que la pilule). */
  onAddBoost?: (key: string, el: HTMLElement) => void;
  forecast: Forecast;
  /** text = découverte chiffrée (ajustement actif) ; sinon teaser + onUnlock (paywall). */
  discovery?: { text: string; onUnlock?: () => void } | null;
  onRemoveLog?: (id: string) => void;
}) {
  const f = forecast;
  const arrow = f.trend === "down" ? "↘" : f.trend === "up" ? "↗" : "→";
  const pill: React.CSSProperties = { height: 32, borderRadius: RADIUS.pill, display: "inline-flex", alignItems: "center", gap: 6, fontSize: FS.base, fontWeight: FW.bold, fontFamily: "inherit" };
  return (
    <div style={{ textAlign: "left", marginTop: first ? 0 : 6 }}>
      {!first && <div style={{ margin: "8px -18px 0", height: 1, background: "rgba(255,255,255,.08)" }} />}
      {/* Une seule ligne de titre (16/12, Gildas) : l'intitulé et le verdict ensemble. */}
      <div style={{ marginTop: first ? 0 : 12, fontSize: FS["2xl"], fontWeight: FW.heavy, letterSpacing: LS.snug, lineHeight: 1.25 }}>
        🔮 Pronostic de récup : {forecastHeadlineShort(f).toLowerCase()}{" "}
        <span aria-hidden style={{ color: f.trend === "down" ? CLR.accentLight : f.trend === "up" ? CLR.successLight : "rgba(255,255,255,.6)" }}>{arrow}</span>
      </div>


      {/* Peu de texte (16/12, Gildas) : ce qui pèse ou aide en pilules fléchées, ce qui peut encore aider en pilules « ＋ »
          à toucher. La règle dit l'ampleur, les pilules disent pourquoi. */}
      {f.causes.length > 0 && (
        <div style={{ marginTop: 12, display: "flex", flexWrap: "wrap", gap: 6 }}>
          {f.causes.map(c => {
            const helps = c.delta > 0;
            return (
              <span key={c.key} aria-label={`${c.label}, ${causeWeight(c.delta)}`} style={{ ...pill, padding: c.logId && onRemoveLog ? "0 4px 0 11px" : "0 12px", background: "rgba(255,255,255,.07)" }}>
                <span aria-hidden>{c.emoji}</span>{c.label}
                <span aria-hidden style={{ fontWeight: FW.heavy, color: helps ? CLR.successLight : CLR.accentLight }}>{helps ? "↑" : "↓"}</span>
                {c.logId && onRemoveLog && (
                  <button onClick={() => onRemoveLog(c.logId!)} aria-label={`Retirer ${c.label}`} style={{ width: 24, height: 24, border: "none", borderRadius: "50%", background: "rgba(255,255,255,.08)", color: "rgba(255,255,255,.7)", fontSize: FS.xs, cursor: "pointer" }}>✕</button>
                )}
              </span>
            );
          })}
        </div>
      )}

      {onAddBoost && f.boosts.length > 0 && <>
        <div style={{ ...TYPE.eyebrowSm, marginTop: 14, color: "rgba(255,255,255,.45)" }}>Pour accélérer ta récup d'ici demain</div>
        <div style={{ marginTop: 6, display: "flex", flexWrap: "wrap", gap: 6 }}>
          {f.boosts.map(b => (
            <button key={b.key} type="button" onClick={e => onAddBoost(b.key, e.currentTarget)} aria-label={`Noter ${b.label} : ${rateLabel(b.rateGain)} de rythme en plus`}
              style={{ ...pill, padding: "0 12px", border: "1.5px dashed rgba(255,255,255,.35)", background: "transparent", color: "#fff", cursor: "pointer" }}>
              <span aria-hidden style={{ fontWeight: FW.heavy }}>＋</span><span aria-hidden>{b.emoji}</span>{b.label}
              <span aria-hidden style={{ fontFamily: FONT.mono, fontSize: FS.xs, color: "rgba(255,255,255,.6)" }}>+{rateLabel(b.rateGain)}</span>
            </button>
          ))}
        </div>
      </>}

      {onSeeTomorrow && (
        <button type="button" onClick={onSeeTomorrow} style={{ marginTop: 12, padding: 0, border: "none", background: "none", color: "rgba(255,255,255,.75)", fontFamily: "inherit", fontSize: FS.base, fontWeight: FW.heavy, cursor: "pointer" }}>
          {he ? "Voir sa séance de demain ›" : "Voir ta séance de demain ›"}
        </button>
      )}

      {discovery && (
        <div style={{ marginTop: 10, display: "flex", gap: 10, alignItems: "flex-start", padding: 12, borderRadius: RADIUS.control, background: "rgba(255,255,255,.05)" }}>
          <span aria-hidden style={{ fontSize: FS.xl, lineHeight: "20px" }}>✨</span>
          <span style={{ flex: 1, minWidth: 0 }}>
            <span style={{ ...TYPE.eyebrowSm, display: "block", color: "rgba(255,255,255,.45)" }}>Nouveau sur toi</span>
            <span style={{ display: "block", marginTop: 3, fontSize: FS.md, lineHeight: 1.4, fontWeight: FW.semibold }}>{discovery.text}</span>
            {discovery.onUnlock && (
              <button onClick={discovery.onUnlock} style={{ marginTop: 8, height: 32, padding: "0 12px", borderRadius: RADIUS.pill, border: "none", cursor: "pointer", fontFamily: "inherit", fontSize: FS.base, fontWeight: FW.heavy, color: CLR.night, background: "#fff" }}>Voir combien chez toi</button>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
