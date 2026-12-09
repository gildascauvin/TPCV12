"use client";
import { CLR, FS, FW, LS, RADIUS, GRAD, alpha, FONT, TYPE } from "@/lib/theme";

/* Decorative static app preview rendered behind auth/onboarding screens */
export default function AuthBackground({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ position: "fixed", inset: 0 }}>
      {/* ── Fake app preview (blurred) ── */}
      <div style={{
        position: "absolute", inset: 0,
        background: CLR.page,
        filter: "blur(2px) saturate(0.9)",
        transform: "scale(1.04)",
        pointerEvents: "none", userSelect: "none",
        overflow: "hidden",
      }}>
        {/* Calendar header */}
        <div style={{ background: "#fff", borderBottom: "1px solid rgba(0,0,0,.07)", padding: "14px 18px 12px", display: "flex", gap: 6, justifyContent: "center" }}>
          {["L","M","M","J","V","S","D"].map((d, i) => (
            <div key={i} style={{ flex: 1, maxWidth: 44, display: "flex", flexDirection: "column", alignItems: "center", gap: 4 }}>
              <div style={{ fontSize: FS["2xs"], fontWeight: FW.bold, color: CLR.muted, letterSpacing: LS.caps }}>{d}</div>
              <div style={{
                width: 34, height: 34, borderRadius: "50%",
                background: i === 2 ? GRAD.cta : "transparent",
                display: "flex", alignItems: "center", justifyContent: "center",
                fontSize: FS.md, fontWeight: i === 2 ? FW.black : FW.semibold,
                color: i === 2 ? "#fff" : CLR.ink,
              }}>{11 + i}</div>
              {i === 1 && <div style={{ width: 5, height: 5, borderRadius: "50%", background: CLR.accent }} />}
            </div>
          ))}
        </div>

        <div style={{ padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
          {/* Wellness card */}
          <div style={{
            borderRadius: RADIUS.card, padding: 18,
            background: `radial-gradient(circle at 87% 5%,${alpha(CLR.accent, 0.32)},transparent 30%), linear-gradient(135deg,${CLR.ink} 0%,${CLR.slate} 54%,${CLR.ink} 100%)`,
            display: "flex", alignItems: "center", gap: 16,
          }}>
            {/* Ring */}
            <div style={{ position: "relative", width: 80, height: 80, flexShrink: 0 }}>
              <svg width="80" height="80" viewBox="0 0 80 80">
                <circle cx="40" cy="40" r="33" fill="none" stroke="rgba(255,255,255,.12)" strokeWidth="7" />
                <circle cx="40" cy="40" r="33" fill="none" stroke={CLR.accent} strokeWidth="7"
                  strokeDasharray={`${2 * Math.PI * 33 * 0.78} ${2 * Math.PI * 33}`}
                  strokeDashoffset={2 * Math.PI * 33 * 0.25}
                  strokeLinecap="round" transform="rotate(-90 40 40)" />
              </svg>
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center" }}>
                <div style={{ fontFamily: FONT.mono, fontSize: FS["4xl"], fontWeight: FW.bold, color: "#fff", letterSpacing: LS.tight, lineHeight: 1 }}>78</div>
                <div style={{ fontSize: FS["3xs"], color: "rgba(255,255,255,.6)", fontWeight: FW.bold, marginTop: 2 }}>RÉCUP.</div>
              </div>
            </div>
            <div>
              <div style={{ ...TYPE.eyebrow, color: "rgba(255,255,255,.55)", marginBottom: 4 }}>Zone stable</div>
              <div style={{ fontFamily: FONT.display, fontSize: FS["2xl"], fontWeight: FW.bold, color: "#fff", letterSpacing: LS.tight, lineHeight: 1.2 }}>Bonne forme,<br />prêt à performer</div>
              <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                {[["😴","7h30"],["💆","Récup"],["⚡","Motiv"]].map(([icon, label]) => (
                  <div key={label} style={{ background: "rgba(255,255,255,.10)", borderRadius: RADIUS.chip, padding: "4px 8px", fontSize: FS["2xs"], color: "rgba(255,255,255,.75)", fontWeight: FW.bold }}>
                    {icon} {label}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Session cards */}
          {[
            { name: "Squat lourd 5×5", diff: 8, tag: "Dure", tagColor: CLR.accent, tagBg: CLR.dangerTint, done: false },
            { name: "Interval run 6×400m", diff: 6, tag: "Modérée", tagColor: CLR.warnDeep, tagBg: CLR.warnTint, done: true },
            { name: "Récupération active", diff: 3, tag: "Facile", tagColor: CLR.success, tagBg: CLR.successTint, done: false },
          ].map((s, i) => (
            <div key={i} style={{
              background: s.done ? CLR.surfaceAlt : "#fff",
              border: "1px solid rgba(0,0,0,.08)", borderRadius: RADIUS.block, padding: "14px 16px",
              display: "flex", alignItems: "center", justifyContent: "space-between",
              opacity: s.done ? 0.65 : 1,
            }}>
              <div>
                <div style={{ fontSize: FS.lg, fontWeight: FW.black, color: CLR.ink, letterSpacing: LS.tight, textDecoration: s.done ? "line-through" : "none" }}>{s.name}</div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 5 }}>
                  <div style={{ width: 56, height: 5, borderRadius: RADIUS.chip, background: "rgba(0,0,0,.08)", overflow: "hidden" }}>
                    <div style={{ width: `${Math.max(22, Math.min(100, s.diff * 10))}%`, height: "100%", background: s.tagColor, borderRadius: RADIUS.chip }} />
                  </div>
                  <span style={{ fontFamily: FONT.mono, fontSize: FS["2xs"], background: s.tagBg, color: s.tagColor, borderRadius: RADIUS.pill, padding: "2px 7px", fontWeight: FW.bold }}>{s.tag}</span>
                </div>
              </div>
              <div style={{ width: 34, height: 34, borderRadius: RADIUS.control, background: s.done ? CLR.successTint : GRAD.cta, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {s.done
                  ? <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={CLR.success} strokeWidth="2.5" strokeLinecap="round"><polyline points="20 6 9 17 4 12" /></svg>
                  : <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round"><polyline points="9 18 15 12 9 6" /></svg>
                }
              </div>
            </div>
          ))}
        </div>

        {/* Bottom nav */}
        <div style={{
          position: "absolute", bottom: 0, left: 0, right: 0,
          background: "linear-gradient(180deg,rgba(52,84,61,0.96),rgba(31,58,42,0.98))",
          padding: "10px 32px 20px",
          display: "flex", justifyContent: "space-around",
        }}>
          {[["📅","Aujourd'hui",true],["📆","Semaine",false],["💡","Conseils",false],["👤","Profil",false]].map(([icon, label, active]) => (
            <div key={String(label)} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, opacity: active ? 1 : 0.55 }}>
              <div style={{ fontSize: FS["3xl"] }}>{icon}</div>
              <div style={{ fontSize: FS["3xs"], fontWeight: FW.bold, color: "#fff", letterSpacing: LS.wide }}>{String(label).toUpperCase()}</div>
            </div>
          ))}
        </div>
      </div>

      {/* ── Dark overlay ── */}
      <div style={{
        position: "absolute", inset: 0,
        background: `linear-gradient(160deg, rgba(0,0,0,.82) 0%, ${alpha(CLR.night, 0.88)} 60%, rgba(30,12,0,.84) 100%)`,
        backdropFilter: "blur(1px)",
      }} />

      {/* ── Content (card, form, etc.) — independent scroll layer ── */}
      <div style={{
        position: "absolute", inset: 0, zIndex: 10,
        overflowY: "auto",
      }}>
        <div style={{
          minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center",
          padding: 20,
        }}>
          {children}
        </div>
      </div>
    </div>
  );
}
