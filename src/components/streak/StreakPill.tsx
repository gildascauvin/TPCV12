"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import posthog from "@/lib/ph";
import { useInstallMode, runInstall } from "@/lib/pwaInstall";
import { useOnboardingProgress, refreshOnboardingProgress, OPEN_QUICKADD, OPEN_PRIMING } from "@/lib/onboardingProgress";
import { useStreak, refreshStreak, localToday, unseenRewards, markRewardsSeen } from "@/lib/streakClient";
import type { Reward, RewardKey } from "@/lib/streak";
import { WeekStrip, RewardRail, RewardReveal, streakLine, recordLine } from "@/components/streak/StreakView";
import { Flame } from "@/components/streak/Flame";
import { useSheetDismiss } from "@/hooks/useSheetDismiss";
import { SheetGrip, SheetClose, SHEET_RADIUS, SHEET_SHADOW, SHEET_BACKDROP, SHEET_IN, SHEET_NARROW } from "@/components/ui/sheetFrame";
import { CLR, FS, FW, LS, RADIUS, alpha, FONT } from "@/lib/theme";

/* Puce de série du header (P1, 24/11/2026) : remplace la checklist d'onboarding côté sportif, à la même
   place. 🔥 et le nombre de jours, rien d'autre (Gildas : pas d'action écrite dans la puce, pas d'anneau).
   Le panneau garde le rôle de guide de la checklist : la prochaine récompense mène à l'action, et il
   s'ouvre seul une fois par jour tant que les premières récompenses ne sont pas toutes gagnées et que
   la journée n'est pas validée. Côté coach, la checklist reste (voir CalendarHeader). */

const AUTO_KEY = "tpc_streak_auto_opened";
const FIRST_STEPS = new Set(["form", "build", "adjust", "unlock"]);

export default function StreakPill() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const sandbox = pathname.startsWith("/sandbox");
  useOnboardingProgress(!sandbox); // garde les événements onboarding_checklist_*_completed (funnels)
  const s = useStreak(!sandbox);
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<RewardKey | null>(null);
  const drag = useSheetDismiss(() => setOpen(false), open);
  const [fresh, setFresh] = useState<Reward | null>(null);
  const installMode = useInstallMode();

  useEffect(() => { if (!sandbox) { refreshStreak(); refreshOnboardingProgress(); } }, [pathname, sandbox]);

  useEffect(() => {
    if (!s?.enabled || s.record === 0) return;
    const firstPending = s.rewards.some(r => FIRST_STEPS.has(r.key) && !r.earned);
    if (!firstPending || s.todayState.validated) return;
    const today = localToday();
    let last: string | null = null;
    try { last = localStorage.getItem(AUTO_KEY); } catch { /* stockage indisponible */ }
    if (last === today) return;
    setOpen(true);
    posthog.capture("streak_panel_opened", { auto: true, current: s.current });
    try { localStorage.setItem(AUTO_KEY, today); } catch { /* idem */ }
  }, [s]);

  useEffect(() => {
    if (!open || !s?.enabled) return;
    const u = unseenRewards(s);
    if (u[0]) { setFresh(u[0]); markRewardsSeen(u.map(r => r.key)); posthog.capture("streak_reward_revealed", { reward: u[0].key, surface: "panel" }); }
  }, [open, s]);

  useEffect(() => {
    if (open && installMode) posthog.capture("pwa_install_cta_viewed", { surface: "streak", mode: installMode });
  }, [open, installMode]);

  /* Feuille du bas : Échap ferme, le fond ne défile pas. */
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [open]);

  /* 14/12 (Gildas : « le streak qui commence à 0, autant pas le mettre dès l'arrivée ») : la série apparaît au
     premier jour validé (séance faite), pas avant. */
  if (!s?.enabled || s.record === 0) return null;

  function runReward(r: Reward) {
    posthog.capture("streak_next_reward_clicked", { reward: r.key });
    if (FIRST_STEPS.has(r.key)) posthog.capture("onboarding_checklist_step_clicked", { role: "athlete", step: r.key, done: r.earned, surface: "streak" });
    setOpen(false);
    if (r.key === "form") router.push("/today?checkin=1");
    else if (r.key === "build") {
      if ((window as unknown as { __tpcActivityPill?: number }).__tpcActivityPill) window.dispatchEvent(new Event(OPEN_QUICKADD));
      else { try { sessionStorage.setItem("tpc_open_activity_pill", "1"); } catch { /* idem */ } router.push("/today"); }
    }
    else if (r.key === "adjust") router.push("/today?today=1");
    else if (r.key === "unlock") window.dispatchEvent(new CustomEvent(OPEN_PRIMING, { detail: { source: "streak" } }));
  }
  const earned = s.rewards.filter(r => r.earned).length;

  return (
    <>
      <button
        onClick={() => { setOpen(o => !o); setSelected(null); setFresh(null); if (!open) posthog.capture("streak_panel_opened", { auto: false, current: s.current }); }}
        aria-expanded={open}
        aria-label={`Ta série : ${s.current} jour${s.current > 1 ? "s" : ""}${s.todayState.validated ? ", journée validée" : ", journée à valider"}`}
        style={{
          height: 40, flexShrink: 0, display: "flex", alignItems: "center", gap: 6, padding: "0 14px 0 10px", borderRadius: RADIUS.pill, cursor: "pointer",
          background: s.todayState.validated ? alpha(CLR.accentBright, 0.16) : "rgba(255,255,255,.08)",
          border: `1px solid ${s.todayState.validated ? alpha(CLR.accentLight, 0.5) : "rgba(255,255,255,.16)"}`,
          color: s.todayState.validated ? "#fff" : "rgba(255,255,255,.75)",
          fontFamily: "inherit", fontSize: FS.lg, fontWeight: FW.heavy, fontVariantNumeric: "tabular-nums", transition: "background .3s, border-color .3s",
        }}
      >
        <Flame lit={s.todayState.validated} size={20} />{s.current}
      </button>
      {open && createPortal(
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 2147483090, background: SHEET_BACKDROP }} />
          <div role="dialog" aria-modal="true" aria-label="Ta série" style={{
            position: "fixed", left: 0, right: 0, bottom: 0, marginLeft: "auto", marginRight: "auto", zIndex: 2147483095, width: SHEET_NARROW,
            maxHeight: "88dvh", overflowY: "auto", animation: SHEET_IN,
            background: CLR.ink, borderRadius: SHEET_RADIUS,
            padding: "0 18px calc(22px + env(safe-area-inset-bottom, 0px))",
            boxShadow: SHEET_SHADOW, color: "#fff", ...drag.style,
          }} ref={drag.contentRef}>
            <SheetGrip dark handle={drag.handle} />
            <SheetClose dark onClose={() => setOpen(false)} />
            {(

              <>
                <div style={{ textAlign: "center", margin: "0 -18px", padding: "14px 18px 4px", background: s.todayState.validated ? `radial-gradient(90% 80% at 50% 0%, ${alpha(CLR.accentStrong, 0.28)}, ${alpha(CLR.ink, 0)} 75%)` : "none" }}>
                  <Flame lit={s.todayState.validated} size={64} glow />
                  <div style={{ fontFamily: FONT.display, fontSize: FS.d2, fontWeight: FW.heavy, letterSpacing: LS.tighter, lineHeight: 1, marginTop: 6, fontVariantNumeric: "tabular-nums" }}>{s.current}</div>
                  <div style={{ fontSize: FS.md, fontWeight: FW.bold, color: "rgba(255,255,255,.75)", marginTop: 4 }}>{s.current === 0 ? "ta série commence aujourd'hui" : s.current > 1 ? "jours d'affilée" : "jour d'affilée"}</div>
                  {streakLine(s) && <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.6)", marginTop: 8, lineHeight: 1.45 }}>{streakLine(s)}</div>}
                </div>
                <div style={{ marginTop: 14 }}><WeekStrip s={s} /></div>
                <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.5)", textAlign: "center", marginTop: 10 }}>{recordLine(s)}</div>
                {fresh && <div style={{ marginTop: 14 }}><RewardReveal r={fresh} /></div>}
                {/* P4 (28/11) : la grille de récompenses est remplacée par « Ta progression », le parcours de
                   l'onglet Objectifs (trainingPath.ts). La série reste ici, le parcours là-bas. */}
                <button type="button" onClick={() => { posthog.capture("streak_progression_opened"); setOpen(false); router.push("/conseils"); }}
                  style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", width: "100%", marginTop: 16, padding: "12px", borderRadius: RADIUS.block, cursor: "pointer", fontFamily: "inherit", background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.12)", color: "#fff" }}>
                  <span style={{ fontSize: FS["3xl"], flexShrink: 0 }} aria-hidden>🧭</span>
                  <span style={{ flex: 1, minWidth: 0 }}>
                    <span style={{ display: "block", fontSize: FS.lg, fontWeight: FW.heavy }}>Ta progression</span>
                    <span style={{ display: "block", fontSize: FS.base, color: "rgba(255,255,255,.62)", marginTop: 2 }}>Bien t&apos;entraîner, chapitre par chapitre</span>
                  </span>
                  <span style={{ opacity: .6 }} aria-hidden>›</span>
                </button>
                {installMode && (
                  <button onClick={() => { setOpen(false); runInstall("checklist"); }} style={{ display: "flex", alignItems: "center", gap: 12, textAlign: "left", width: "100%", marginTop: 10, padding: "11px 12px", borderRadius: RADIUS.control, cursor: "pointer", fontFamily: "inherit", background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.12)", color: "#fff" }}>
                    <span style={{ fontSize: FS["2xl"], flexShrink: 0 }}>📲</span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: FS.lg, fontWeight: FW.bold }}>Installer l&apos;app</span>
                      <span style={{ display: "block", fontSize: FS.base, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.62)", marginTop: 3 }}>Une icône sur ton écran d&apos;accueil, en un tap.</span>
                    </span>
                  </button>
                )}
              </>
            )}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}

