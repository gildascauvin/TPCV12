"use client";

import { openInvite } from "@/components/coach/InviteHost";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter } from "next/navigation";
import posthog from "@/lib/ph";
import { useInstallMode, runInstall } from "@/lib/pwaInstall";
import {
  useOnboardingProgress, refreshOnboardingProgress, OPEN_QUICKADD, OPEN_PRIMING,
  type OnboardingStep, type OnboardingStepKey,
} from "@/lib/onboardingProgress";
import { CLR, FS, FW, LS, RADIUS, GRAD, SHADOW, alpha, FONT } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";

/* Checklist d'onboarding dans le header (2026-10-01, remplace le wizard post-signup et la bannière
   du haut) : puce de progression à gauche du sélecteur de date + panneau dépliable. Dérivée des
   données (GET /api/onboarding/progress), visible jusqu'à ce que toutes les étapes soient faites.
   S'ouvre toute seule à l'arrivée (une fois par session) et à chaque nouvelle étape cochée. */

const SEEN_KEY = "tpc_onb_seen_count";
const OPENED_KEY = "tpc_onb_opened_session";

/* Le pourquoi de chaque étape (2026-10-01) : une phrase qui vend l'étape, affichée tant qu'elle n'est
   pas faite. Panneau élargi et fond flouté pour leur laisser la place. */
const WHY: Record<"athlete" | "coach", Partial<Record<OnboardingStepKey, string>>> = {
  athlete: {
    form: "10 secondes par jour : c'est ce qui cale ta séance sur ton état réel, pas sur un plan figé.",
    build: "Un programme ou une séance libre : sans séance prévue, il n'y a rien à ajuster.",
    adjust: "Ta 1re décision : alléger, maintenir ou pousser selon ta forme du jour. Puis note ton ressenti.",
    unlock: "Garde la décision chaque jour, tes tendances de charge et de récup, et l'analyse de tes tests.",
  },
  coach: {
    invite: "Ils renseignent leur forme en 10 secondes. Tu la vois chaque jour, sans leur écrire.",
    build: "Assigne un programme : chaque séance devient une décision à prendre au bon moment.",
    adjust: "Coach Control te dit qui alléger, qui pousser. Une décision prend un clic.",
    unlock: "Garde Coach Control pour tout ton groupe, avec la charge, la récup et les tests de chacun.",
  },
};
const PANEL_W = 400;

export default function OnboardingChecklist() {
  const pathname = usePathname() ?? "";
  const router = useRouter();
  const sandbox = pathname.startsWith("/sandbox");
  const progress = useOnboardingProgress(!sandbox);
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);
  const chipRef = useRef<HTMLButtonElement>(null);
  const installMode = useInstallMode();

  // Rafraîchi à chaque changement de page (une étape a pu être faite ailleurs).
  useEffect(() => { if (!sandbox) refreshOnboardingProgress(); }, [pathname, sandbox]);

  const doneCount = progress?.steps.filter(s => s.done).length ?? 0;
  const total = progress?.steps.length ?? 0;

  // Ouverture auto : à l'arrivée (1re page de la session) et quand une étape vient d'être cochée.
  useEffect(() => {
    if (!progress || progress.complete || !total || progress.role === "athlete") return;
    let seen = -1;
    try { seen = Number(localStorage.getItem(SEEN_KEY) ?? "-1"); } catch { /* stockage indisponible */ }
    let openedThisSession = false;
    try { openedThisSession = sessionStorage.getItem(OPENED_KEY) === "1"; } catch { /* idem */ }
    if (!openedThisSession || doneCount > seen) {
      setOpen(true);
      try { sessionStorage.setItem(OPENED_KEY, "1"); localStorage.setItem(SEEN_KEY, String(doneCount)); } catch { /* idem */ }
    }
  }, [progress, doneCount, total]);

  useEffect(() => {
    if (!open) return;
    const place = () => {
      const r = chipRef.current?.getBoundingClientRect();
      const w = Math.min(PANEL_W, window.innerWidth - 24);
      if (r) setPos({ top: r.bottom + 8, left: Math.max(12, Math.min(r.left, window.innerWidth - w - 12)) });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => { window.removeEventListener("resize", place); window.removeEventListener("scroll", place, true); };
  }, [open]);

  useEffect(() => {
    if (open && installMode) posthog.capture("pwa_install_cta_viewed", { surface: "checklist", mode: installMode });
  }, [open, installMode]);

  /* Sportif : la checklist vit désormais dans la puce de série (StreakPill, 24/11/2026), ses étapes sont
     les premières récompenses. Elle reste pour le coach. */
  if (!progress || progress.complete || !total || progress.role === "athlete") return null;
  const role = progress.role;
  const nextStep = progress.steps.find(s => !s.done);

  function runStep(step: OnboardingStep) {
    posthog.capture("onboarding_checklist_step_clicked", { role, step: step.key, done: step.done });
    setOpen(false);
    const go = (path: string) => router.push(path);
    const key: OnboardingStepKey = step.key;
    if (key === "account") return;
    if (key === "form") go("/today?checkin=1");
    else if (key === "build") {
      // Ouvre le tiroir "Planifier" de la pilule d'activité (header). Sur une page sans header
      // (/programmes), on va sur l'accueil et la pilule s'ouvre à son montage.
      if ((window as unknown as { __tpcActivityPill?: number }).__tpcActivityPill) window.dispatchEvent(new Event(OPEN_QUICKADD));
      else {
        try { sessionStorage.setItem("tpc_open_activity_pill", "1"); } catch { /* stockage indisponible */ }
        go(role === "coach" ? "/coach" : "/today");
      }
    }
    else if (key === "adjust") go(role === "coach" ? "/coach?today=1" : "/today?today=1");
    else if (key === "invite") openInvite();
    else if (key === "unlock") window.dispatchEvent(new CustomEvent(OPEN_PRIMING, { detail: { source: "checklist" } }));
  }

  return (
    <>
        <button
          ref={chipRef}
          onClick={() => { setOpen(o => !o); posthog.capture("onboarding_checklist_toggled", { role, open: !open }); }}
          aria-expanded={open}
          aria-label={`Démarrage ${doneCount}/${total}`}
          style={{
            position: "relative", width: 40, height: 40, borderRadius: "50%", flexShrink: 0, padding: 0, cursor: "pointer",
            background: alpha(CLR.accentLight, 0.14), border: `1px solid ${alpha(CLR.accentLight, 0.45)}`, color: CLR.accentPale,
          }}
        >
          <svg width="38" height="38" viewBox="0 0 36 36" aria-hidden="true" style={{ position: "absolute", inset: 0 }}>
            <circle cx="18" cy="18" r="14" fill="none" stroke="rgba(255,255,255,.14)" strokeWidth="3" />
            <circle cx="18" cy="18" r="14" fill="none" stroke={CLR.accentLight} strokeWidth="3" strokeLinecap="round"
              strokeDasharray={`${(doneCount / total) * 88} 88`} transform="rotate(-90 18 18)" />
          </svg>
          <span style={{ position: "relative", fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold }}>{doneCount}/{total}</span>
        </button>
      {open && pos && createPortal(
        <>
          <div onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 2147483090, background: alpha(CLR.night, 0.45), backdropFilter: "blur(6px)", WebkitBackdropFilter: "blur(6px)" }} />
          <div style={{
            position: "fixed", top: pos.top, left: pos.left, zIndex: 2147483095, width: `min(${PANEL_W}px, calc(100vw - 24px))`,
            maxHeight: `calc(100dvh - ${pos.top + 16}px)`, overflowY: "auto",
            background: CLR.ink, border: "1px solid rgba(255,255,255,.14)", borderRadius: RADIUS.card, padding: 18,
            boxShadow: "0 20px 50px rgba(0,0,0,.55)", color: "#fff",
          }}>
            <div style={{ fontFamily: FONT.display, fontSize: FS["3xl"], fontWeight: FW.bold, letterSpacing: LS.tight, marginBottom: 2 }}>
              {role === "coach" ? "Lance ton groupe" : "Lance ton autorégulation"}
            </div>
            <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.6)", marginBottom: 14 }}>
              {doneCount}/{total} étapes · {nextStep ? `Prochaine : ${nextStep.label.toLowerCase()}` : "Tout est prêt"}
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {progress.steps.map((s, i) => {
                /* Étape "Débloque…" mise en avant en CTA tant qu'elle n'est pas faite (2026-10-01). */
                if (s.key === "unlock" && !s.done) {
                  return (
                    <div key={s.key} style={{ marginTop: 8 }}>
                    {WHY[role][s.key] && <div style={{ fontSize: FS.base, color: "rgba(255,255,255,.6)", lineHeight: 1.45, textAlign: "center", margin: "0 6px 10px" }}>{WHY[role][s.key]}</div>}
                    <button
                      onClick={() => runStep(s)}
                      style={buttonStyle("primary", "md", { full: true })}
                    >
                      🔓 {s.label}
                    </button>
                    </div>
                  );
                }
                const isNext = s.key === nextStep?.key;
                return (
                  <button
                    key={s.key}
                    onClick={() => runStep(s)}
                    style={{
                      display: "flex", alignItems: "flex-start", gap: 12, textAlign: "left", width: "100%",
                      padding: "11px 12px", borderRadius: RADIUS.control, cursor: "pointer", fontFamily: "inherit",
                      background: isNext ? alpha(CLR.accentLight, 0.12) : "transparent",
                      border: isNext ? `1px solid ${alpha(CLR.accentLight, 0.35)}` : "1px solid transparent",
                      color: s.done ? "rgba(255,255,255,.45)" : "#fff",
                    }}
                  >
                    <span style={{
                      width: 22, height: 22, borderRadius: "50%", flexShrink: 0, marginTop: 1, display: "flex", alignItems: "center", justifyContent: "center",
                      fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold,
                      background: s.done ? CLR.success : "transparent",
                      border: s.done ? "none" : `1.5px solid ${isNext ? CLR.accentLight : "rgba(255,255,255,.3)"}`,
                      color: s.done ? "#fff" : isNext ? CLR.accentLight : "rgba(255,255,255,.6)",
                    }}>
                      {s.done ? "✓" : i + 1}
                    </span>
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: FS.lg, fontWeight: isNext ? FW.heavy : FW.bold, textDecoration: s.done ? "line-through" : "none" }}>{s.label}</span>
                      {!s.done && WHY[role][s.key] && (
                        <span style={{ display: "block", fontSize: FS.base, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.62)", marginTop: 3 }}>{WHY[role][s.key]}</span>
                      )}
                    </span>
                    {isNext && <span style={{ fontSize: FS.sm, fontWeight: FW.heavy, color: CLR.accentLight }}>→</span>}
                  </button>
                );
              })}
            </div>
            {installMode && (
              <button
                onClick={() => { setOpen(false); runInstall("checklist"); }}
                style={{
                  display: "flex", alignItems: "center", gap: 12, textAlign: "left", width: "100%", marginTop: 12,
                  padding: "11px 12px", borderRadius: RADIUS.control, cursor: "pointer", fontFamily: "inherit",
                  background: "rgba(255,255,255,.05)", border: "1px solid rgba(255,255,255,.12)", color: "#fff",
                }}
              >
                <span style={{ fontSize: FS["2xl"], flexShrink: 0 }}>📲</span>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: FS.lg, fontWeight: FW.bold }}>Installer l'app</span>
                  <span style={{ display: "block", fontSize: FS.base, fontWeight: FW.semibold, lineHeight: 1.45, color: "rgba(255,255,255,.62)", marginTop: 3 }}>
                    Une icône sur ton écran d'accueil, en un tap.
                  </span>
                </span>
              </button>
            )}
          </div>
        </>,
        document.body,
      )}
    </>
  );
}
