"use client";
/* « ＋ Noter un comportement » (15/12/2026, POC « Récupération × trajectoire » écran 3, façon Opal « Concentre-toi ») :
   pilule centrée au-dessus de la barre d'onglets, sur les 3 onglets sportif. Un tap ouvre la feuille ; un tap sur un
   comportement l'enregistre à l'heure actuelle (behavior_logs) et la referme, avec « Annuler » dans le message. La
   grille est triée par tes comportements les plus fréquents (sans le dire). Une erreur : « Annuler » dans le message, ou
   ✕ dans « Ce qui pèse » de la carte « Pour demain ». Noter sur le moment reste un bonus : ce qui n'est pas
   noté se coche au point forme, qui pré-coche ce qui l'a été. Les feuilles et modales (z-index plus haut) la couvrent. */
import { useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import posthog from "@/lib/ph";
import { haptic } from "@/lib/native";
import { createClient } from "@/lib/supabase/client";
import { BEHAVIOR_META } from "@/lib/behaviors";
import { addBehaviorLog, removeBehaviorLog } from "@/lib/behaviorLogs";
import { toast } from "@/lib/toast";
import { fetchLiveSession, LIVE_SESSION_CHANGED } from "@/lib/liveSession";
import { flyToRing } from "@/lib/flyToken";
import { DEFAULT_EFFECTS } from "@/lib/forecast";
import { ringArrive } from "@/components/sessions/DecisionRing";
import SheetModal from "@/components/ui/SheetModal";
import { CLR, FONT, FS, FW, GRAD, RADIUS, TYPE, alpha, LS } from "@/lib/theme";

const TABS = ["/today", "/week", "/conseils"];
/* Brief 16/12 (POC récup × charge) : plus de pilule flottante ; la feuille s'ouvre depuis le bouton orange de l'Accueil
   (« ＋ Noter un comportement », à la place de Maintenir / Alléger le soir et au repos) par cet événement. */
export const OPEN_BEHAVIOR_SHEET = "tpc:open-behavior-sheet";
export const openBehaviorSheet = () => window.dispatchEvent(new Event(OPEN_BEHAVIOR_SHEET));
const ORDER = ["extra_session", "caffeine_late", "screen_late", "walk", "hydration", "late_sleep", "stretching", "heavy_meal", "alcohol", "social_out", "reading", "meditation", "nap", "travel", "cold_shower", "tobacco"];
const hhmm = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
/* Libellés courts de la grille : l'heure remplace « tard » (le seuil horaire est appliqué par le pronostic). */
const SHORT: Record<string, string> = { late_sleep: "Coucher tardif", screen_late: "Écrans tard", caffeine_late: "Caféine tard", social_out: "Sortie", hydration: "Hydratation", walk: "Marche" };

export default function BehaviorPill({ userId }: { userId: string }) {
  const pathname = usePathname() ?? "";
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [freq, setFreq] = useState<Record<string, number>>({});
  /* « Noté aujourd'hui » (15/12, POC écran 6) : ce qui a été noté depuis minuit, avec l'heure et une ✕ pour corriger. */
  const [todayLogs, setTodayLogs] = useState<{ id: string; key: string; logged_at: string }[]>([]);
  const [live, setLive] = useState(false);
  const shown = !live && TABS.some(t => pathname === t || pathname.startsWith(t + "/"));
  /* Heure modifiable (brief) : maintenant par défaut, à corriger avant de toucher le comportement. */
  const [at, setAt] = useState(() => hhmm(new Date()));
  useEffect(() => {
    const on = () => { setAt(hhmm(new Date())); setOpen(true); haptic("light"); posthog.capture("behavior_pill_opened"); };
    window.addEventListener(OPEN_BEHAVIOR_SHEET, on);
    return () => window.removeEventListener(OPEN_BEHAVIOR_SHEET, on);
  }, []);

  /* Séance en direct : la barre « En cours » prend cette place, la pilule s'efface. */
  useEffect(() => {
    let alive = true;
    const check = () => { fetchLiveSession(createClient(), userId).then(s => { if (alive) setLive(!!s); }).catch(() => {}); };
    check();
    window.addEventListener(LIVE_SESSION_CHANGED, check);
    return () => { alive = false; window.removeEventListener(LIVE_SESSION_CHANGED, check); };
  }, [userId]);

  /* Fréquence de chaque comportement sur 60 jours (points forme + notes sur le moment), relue à l'ouverture. */
  useEffect(() => {
    if (!open) return;
    const supabase = createClient();
    const midnight = new Date(); midnight.setHours(0, 0, 0, 0);
    supabase.from("behavior_logs").select("id, key, logged_at").eq("user_id", userId).gte("logged_at", midnight.toISOString()).order("logged_at")
      .then(({ data, error }) => {
        if (error) { console.error("[behavior_pill] notés aujourd'hui", error.message); return; }
        setTodayLogs((data ?? []) as { id: string; key: string; logged_at: string }[]);
      });
    const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
    Promise.all([
      supabase.from("wellness_daily").select("behaviors").eq("user_id", userId).gte("date", since),
      supabase.from("behavior_logs").select("key").eq("user_id", userId).gte("for_date", since),
    ]).then(([w, l]) => {
      if (w.error) console.error("[behavior_pill] points forme", w.error.message);
      if (l.error) console.error("[behavior_pill] notes", l.error.message);
      const f: Record<string, number> = {};
      (w.data ?? []).forEach(r => ((r.behaviors as string[] | null) ?? []).forEach(k => { f[k] = (f[k] ?? 0) + 1; }));
      (l.data ?? []).forEach(r => { f[r.key as string] = (f[r.key as string] ?? 0) + 1; });
      setFreq(f);
    });
  }, [open, userId]);

  if (!shown) return null;

  const keys = ORDER.filter(k => BEHAVIOR_META[k]).sort((a, b) => (freq[b] ?? 0) - (freq[a] ?? 0) || ORDER.indexOf(a) - ORDER.indexOf(b));

  async function log(key: string, el?: HTMLElement) {
    if (busy) return;
    setBusy(true); haptic("light");
    const supabase = createClient();
    const [h, mi] = at.split(":").map(Number), when = new Date();
    if (Number.isFinite(h) && Number.isFinite(mi)) { when.setHours(h, mi, 0, 0); if (when.getTime() > Date.now() + 60000) when.setDate(when.getDate() - 1); }
    const row = await addBehaviorLog(supabase, userId, key, when);
    setBusy(false);
    if (!row) { toast("Pas enregistré. Réessaie dans un instant."); return; }
    /* Les points filent vers le bout de la jauge (bleus/verts s'il aide, orange s'il freine), puis l'essaim se repose. */
    const helps = BEHAVIOR_META[key]?.positive;
    if (el) flyToRing(el, DEFAULT_EFFECTS[key] ?? (helps ? 1 : -1), () => ringArrive(0.5));
    else ringArrive(0.8);
    setOpen(false);
    posthog.capture("behavior_logged", { key, surface: "pill" });
    const m = BEHAVIOR_META[key];
    toast(`${m.emoji} ${SHORT[key] ?? m.label}, ${hhmm(new Date(row.logged_at))} : c'est noté`, {
      action: { label: "Annuler", onClick: () => { removeBehaviorLog(supabase, row.id); posthog.capture("behavior_log_undone", { key }); } },
    });
  }

  return (
    <>
      {/* Feuille claire (16/12, Gildas) : l'alter ego de la feuille des séances, même gabarit (SheetModal). */}
      {open && (
        <SheetModal fit label="Noter un comportement" onClose={() => setOpen(false)}>
            <div style={{ fontSize: FS["2xl"], fontWeight: FW.bold, letterSpacing: LS.tighter }}>Noter un comportement</div>
            {todayLogs.length > 0 && (
              <>
                <div style={{ ...TYPE.eyebrowSm, marginTop: 16, color: CLR.muted }}>Noté aujourd&apos;hui</div>
                <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 6 }}>
                  {todayLogs.map(l => {
                    const m = BEHAVIOR_META[l.key];
                    return (
                      <div key={l.id} style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 40, padding: "0 6px 0 12px", borderRadius: RADIUS.control, background: "#fff", boxShadow: `inset 0 0 0 1px ${CLR.line}` }}>
                        <span aria-hidden style={{ fontSize: FS.xl }}>{m?.emoji ?? "•"}</span>
                        <span style={{ flex: 1, minWidth: 0, fontSize: FS.md, fontWeight: FW.bold }}>{SHORT[l.key] ?? m?.label ?? l.key}</span>
                        <span style={{ fontFamily: FONT.mono, fontSize: FS.xs, fontWeight: FW.bold, color: CLR.muted }}>{hhmm(new Date(l.logged_at))}</span>
                        <button onClick={async () => {
                          const ok = await removeBehaviorLog(createClient(), l.id);
                          if (ok) { setTodayLogs(prev => prev.filter(x => x.id !== l.id)); posthog.capture("behavior_log_undone", { key: l.key, surface: "sheet" }); }
                          else toast("Pas retiré. Réessaie dans un instant.");
                        }} aria-label={`Retirer ${SHORT[l.key] ?? m?.label ?? l.key}`} style={{ width: 30, height: 30, border: "none", borderRadius: "50%", background: CLR.page, color: CLR.ink, fontSize: FS.base, cursor: "pointer" }}>✕</button>
                      </div>
                    );
                  })}
                </div>
              </>
            )}
            <div style={{ marginTop: 16, display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <span style={{ ...TYPE.eyebrowSm, color: CLR.muted }}>Ajouter</span>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: FS.base, fontWeight: FW.bold, color: CLR.ink }}>
                Heure
                <input type="time" value={at} onChange={e => setAt(e.target.value)} aria-label="Heure du comportement"
                  style={{ height: 34, padding: "0 10px", borderRadius: RADIUS.control, border: `1px solid ${CLR.line}`, background: "#fff", color: CLR.ink, fontFamily: FONT.mono, fontSize: FS.xl, fontWeight: FW.bold }} />
              </label>
            </div>
            <div style={{ marginTop: 6, display: "grid", gridTemplateColumns: "repeat(4, minmax(0, 1fr))", gap: 6 }}>
              {keys.map(k => {
                const m = BEHAVIOR_META[k];
                return (
                  <button key={k} disabled={busy} onClick={e => log(k, e.currentTarget)} style={{
                    minHeight: 64, borderRadius: RADIUS.control, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4,
                    padding: "6px 2px", fontFamily: "inherit", cursor: busy ? "default" : "pointer", color: CLR.ink,
                    background: "#fff", border: `1px solid ${m.positive ? alpha(CLR.success, 0.35) : CLR.line}`,
                  }}>
                    <span style={{ fontSize: FS.xl, lineHeight: 1 }}>{m.emoji}</span>
                    <span style={{ fontSize: FS.xs, fontWeight: FW.bold, textAlign: "center", lineHeight: 1.2 }}>{SHORT[k] ?? m.label}</span>
                  </button>
                );
              })}
            </div>
        </SheetModal>
      )}
    </>
  );
}
