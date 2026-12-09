"use client";

import SessionRing from "@/components/calendar/SessionRing";
import { ExerciseLineView, sessionLineContexts } from "@/components/sessions/ExerciseLineView";
import DiffGauge from "@/components/calendar/DiffGauge";
import ZoneSparkline from "@/components/conseils/ZoneSparkline";
import SparkLineClient, { FORM_ZONES } from "@/components/conseils/SparkLineClient";
import ZoneBadge from "@/components/conseils/ZoneBadge";
import { METRIC_DEFINITIONS } from "@/lib/fatigueSignature";
import type { ShareResourceType } from "@/lib/share";
import { ShareRing, ShareChip, ShareExerciseList, type ShareBehavior } from "./ShareCardParts";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT, TYPE } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

// Même rendu de ligne que dans l'app (contexte de séance pour la catégorie héritée et les blocs).
function enrichedLine(lines: string[]) {
  const ctxs = sessionLineContexts(lines);
  return (line: string, i: number) => <ExerciseLineView text={line} ctx={ctxs[i]} />;
}

/* Rendu public de /share/[id] — un snapshot figé au moment du partage (jamais un pointeur live
   vers la ligne source), aucune notion de connecté/non-connecté (décision explicite, aucune donnée
   sensible dans ces 5 types). Charge/Récupération réutilisent directement ZoneSparkline/
   SparkLineClient/ZoneBadge — les vrais composants de /conseils, pas une réinvention simplifiée :
   ce sont eux qui portent déjà les bandes de zone, labels de jour et légendes (définition au tap
   sur chaque badge), donc le partage reste lisible sans le contexte de l'app autour. "use client"
   nécessaire pour ces 3 composants (tooltips/hover). */

interface Badge { key: string; label: string; color: string }

function BadgeRow({ badges }: { badges: Badge[] }) {
  if (!badges.length) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
      {badges.map((b, i) => (
        <ZoneBadge key={i} label={b.label} color={b.color} definition={METRIC_DEFINITIONS[b.key as keyof typeof METRIC_DEFINITIONS]} size="sm" />
      ))}
    </div>
  );
}

function Card({ children, dark, maxWidth = 460 }: { children: React.ReactNode; dark?: boolean; maxWidth?: number }) {
  return (
    <div style={{
      borderRadius: RADIUS.card, padding: 22, maxWidth, margin: "0 auto",
      background: dark ? `linear-gradient(145deg,${CLR.ink},${CLR.slate})` : "#fff",
      color: dark ? "#fff" : CLR.ink,
      boxShadow: "0 24px 60px rgba(0,0,0,.14)",
      border: dark ? "1px solid rgba(255,255,255,.08)" : "1px solid rgba(0,0,0,.06)",
    }}>
      {children}
    </div>
  );
}

export default function ShareView({ resourceType, snapshot }: { resourceType: ShareResourceType; snapshot: Record<string, unknown> }) {
  const s = snapshot as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

  return (
    <div style={{ minHeight: "100vh", background: CLR.page, padding: "40px 16px 60px" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, justifyContent: "center", marginBottom: 22 }}>
        <div style={{ width: 22, height: 22, borderRadius: RADIUS.chip, background: GRAD.cta }} />
        <span style={{ fontFamily: FONT.display, fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.tight, color: CLR.ink }}>ThePerfClub</span>
      </div>

      {resourceType === "wellness" && (
        <Card dark>
          <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 16 }}>
            <ShareRing score={s.score ?? null} />
            <div>
              <div style={{ ...TYPE.eyebrow, color: CLR.accentLight, marginBottom: 4 }}>Score &amp; conseils</div>
              <div style={{ fontFamily: FONT.mono, fontSize: FS["5xl"], fontWeight: FW.bold, letterSpacing: LS.tight }}>{s.zoneLabel}</div>
              {Array.isArray(s.behaviors) && s.behaviors.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 8 }}>
                  {s.behaviors.map((b: ShareBehavior, i: number) => <ShareChip key={i} b={b} />)}
                </div>
              )}
            </div>
          </div>
          <div style={{ height: 1, background: "rgba(255,255,255,.08)", margin: "14px 0" }} />
          <div style={{ ...TYPE.eyebrow, color: CLR.accentLight, marginBottom: 10 }}>✦ Conseils</div>
          <div style={{ background: "rgba(255,255,255,.05)", borderRadius: RADIUS.block, padding: "12px 14px", marginBottom: 8 }}>
            <div style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.6)", marginBottom: 4 }}>⚡ Entraînement</div>
            <div style={{ fontSize: FS.md, lineHeight: 1.5 }}>{s.trainingAdvice}</div>
          </div>
          <div style={{ background: "rgba(255,255,255,.05)", borderRadius: RADIUS.block, padding: "12px 14px" }}>
            <div style={{ ...TYPE.eyebrowSm, color: "rgba(255,255,255,.6)", marginBottom: 4 }}>🌿 Récupération</div>
            <div style={{ fontSize: FS.md, lineHeight: 1.5 }}>{s.recoveryAdvice}</div>
          </div>
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.35)", marginTop: 14, textAlign: "center" }}>Partagé par {s.authorName}</div>
        </Card>
      )}

      {resourceType === "session" && (
        <Card>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 12 }}>
            <span style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, letterSpacing: LS.tight }}>{s.name}</span>
            <span style={{ fontFamily: FONT.mono, fontSize: FS["2xs"], fontWeight: FW.bold, padding: "4px 10px", borderRadius: RADIUS.pill, background: s.done ? alpha(CLR.success, 0.13) : alpha(CLR.accent, 0.1), color: s.done ? CLR.success : CLR.accent }}>
              {s.done ? "Terminé" : "Prévu"}
            </span>
          </div>
          {/* Même anneau que le Planning (06/11) à la place de la barre. */}
          {s.difficulty != null && <div style={{ display: "flex", justifyContent: "center", marginBottom: 14 }}><SessionRing session={{ date: "9999-12-31", done: false, target_difficulty: s.difficulty }} today="" size={92} dark /></div>}
          <ShareExerciseList exercises={s.exercises ?? []} renderLine={enrichedLine(s.exercises ?? [])} />
          <div style={{ fontSize: FS.xs, color: CLR.muted, marginTop: 14, textAlign: "center" }}>Partagé par {s.authorName}</div>
        </Card>
      )}

      {resourceType === "charge" && (
        <Card dark>
          <div style={{ fontFamily: FONT.mono, fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.snug, marginBottom: 8 }}>⚡ Charge</div>
          <BadgeRow badges={s.badges ?? []} />
          <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.75)", lineHeight: 1.5, marginBottom: 14 }}>{s.insight}</div>
          <ZoneSparkline points={s.points ?? []} dates={s.dates ?? []} loads={s.loads} monotony={s.monotony} strain={s.strain} height={168} weekLabels={s.weekLabels} />
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.3)", marginTop: 16, textAlign: "center" }}>Partagé par {s.authorName ?? "un membre ThePerfClub"}</div>
        </Card>
      )}

      {resourceType === "recuperation" && (
        <Card dark>
          <div style={{ fontFamily: FONT.mono, fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.snug, marginBottom: 8 }}>🌿 Récupération</div>
          <BadgeRow badges={s.badges ?? []} />
          <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.75)", lineHeight: 1.5, marginBottom: 14 }}>{s.insight}</div>
          <SparkLineClient
            points={s.points ?? []} dates={s.dates ?? []} color={s.color ?? CLR.info}
            maxVal={100} height={168} metricType="recovery" uid="share-recuperation" chartType="line" sequentialFill
            points2={s.points2} points2Raw={s.points2Raw} zones2={FORM_ZONES}
            weekLabels={s.weekLabels}
          />
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.25)", fontStyle: "italic", textAlign: "right", marginTop: 4 }}>
            Dégradé bleu = récupération (clair = en forme) · Pointillé coloré = Forme
          </div>
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.3)", marginTop: 12, textAlign: "center" }}>Partagé par {s.authorName ?? "un membre ThePerfClub"}</div>
        </Card>
      )}

      {resourceType === "signature" && (
        <Card dark maxWidth={620}>
          {s.insight && (
            <div style={{ background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.10)", borderRadius: RADIUS.block, padding: "13px 15px", fontSize: FS.md, color: "rgba(255,255,255,.88)", lineHeight: 1.5, fontWeight: FW.semibold, marginBottom: 20 }}>
              {s.emoji} {s.action && <span style={{ fontFamily: FONT.mono, textTransform: "uppercase", letterSpacing: LS.wide, color: CLR.accentLight }}>{s.action} — </span>}{s.insight}
            </div>
          )}
          <div style={{ fontFamily: FONT.mono, fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.snug, marginBottom: 8 }}>⚡ Charge</div>
          <ZoneSparkline points={s.chargePoints ?? []} dates={s.dates ?? []} loads={s.chargeLoads} monotony={s.chargeMonotony} strain={s.chargeStrain} height={150} weekLabels={s.weekLabels} />
          <div style={{ fontFamily: FONT.mono, fontSize: FS.base, fontWeight: FW.bold, letterSpacing: LS.snug, margin: "20px 0 8px" }}>🌿 Récupération</div>
          <SparkLineClient
            points={s.recoveryPoints ?? []} dates={s.dates ?? []} color={s.recoveryColor ?? CLR.info}
            maxVal={100} height={150} metricType="recovery" uid="share-signature" chartType="line" sequentialFill
            points2={s.recoveryPoints2} zones2={FORM_ZONES}
            weekLabels={s.weekLabels}
          />
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.3)", marginTop: 16, textAlign: "center" }}>Partagé par {s.authorName ?? "un membre ThePerfClub"}</div>
        </Card>
      )}

      {resourceType === "coach_athlete" && (
        <Card dark>
          <div style={{ display: "flex", gap: 16, alignItems: "center", marginBottom: 14 }}>
            <ShareRing score={s.score ?? null} />
            <div>
              <div style={{ ...TYPE.eyebrow, color: CLR.accentLight, marginBottom: 4 }}>Coach control</div>
              <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, letterSpacing: LS.tight }}>{s.athleteName}</div>
              {Array.isArray(s.behaviors) && s.behaviors.length > 0 && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 5, marginTop: 8 }}>
                  {s.behaviors.map((b: ShareBehavior, i: number) => <ShareChip key={i} b={b} />)}
                </div>
              )}
            </div>
          </div>
          <div style={{
            borderRadius: RADIUS.block, padding: "12px 14px", marginBottom: s.topSession ? 12 : 0,
            background: s.isPriority ? alpha(CLR.accent, 0.16) : alpha(CLR.success, 0.14),
            border: `1px solid ${s.isPriority ? alpha(CLR.accent, 0.3) : alpha(CLR.success, 0.3)}`,
            fontSize: FS.base, lineHeight: 1.45, fontWeight: FW.semibold,
          }}>
            {s.isPriority ? "⚠️" : "👌"} {s.decision}
          </div>
          {s.topSession && (
            <div style={{ background: "#fff", borderRadius: RADIUS.block, padding: "10px 12px", color: CLR.ink }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 6 }}>
                <span style={{ fontFamily: FONT.mono, fontSize: FS.sm, fontWeight: FW.bold }}>{s.topSession.name}</span>
                <span style={{ fontFamily: FONT.mono, fontSize: FS["3xs"], fontWeight: FW.bold, padding: "2px 8px", borderRadius: RADIUS.pill, background: s.topSession.done ? alpha(CLR.success, 0.12) : alpha(CLR.accent, 0.1), color: s.topSession.done ? CLR.success : CLR.accent }}>
                  {s.topSession.done ? "Terminé" : "Prévu"}
                </span>
              </div>
              {s.topSession.difficulty != null && <div style={{ marginBottom: Array.isArray(s.topSession.exercises) && s.topSession.exercises.length ? 8 : 0 }}><SessionRing session={{ date: "9999-12-31", done: false, target_difficulty: s.topSession.difficulty }} today="" size={64} dark /></div>}
              {Array.isArray(s.topSession.exercises) && s.topSession.exercises.length > 0 && <ShareExerciseList exercises={s.topSession.exercises} renderLine={enrichedLine(s.topSession.exercises)} />}
            </div>
          )}
          <div style={{ fontSize: FS.xs, color: "rgba(255,255,255,.35)", marginTop: 14, textAlign: "center" }}>Partagé par {s.authorName}</div>
        </Card>
      )}

      <div style={{ maxWidth: 460, margin: "22px auto 0" }}>
        <a
          href="/login"
          style={buttonStyle("primary", "lg")}
        >
          Accéder à ThePerfClub →
        </a>
      </div>
    </div>
  );
}
