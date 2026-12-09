import { Skel } from "@/components/ui/Skeleton";
import { DARK_CARD_BG, RADIUS } from "@/lib/theme";

/* Squelette de l'onglet Objectifs, calqué sur ConseilsClient + ProgressionCurve (04/12/2026) : bandeau d'activité
   48 px + rangée du haut, puis le verdict centré, la courbe « Ta progression » (aux proportions du POC) et
   l'encadré du conseil ; la feuille « Tes objectifs » repliée en bas (blanche, 140 px, largeur de sheetWidth). CSS seul. */
const CSS = `
.sko-sheet{width:100vw}
@media (min-width:640px){
  .sko-sheet{width:672px}
}
@media (min-width:1024px){ .sko-sheet{width:936px} }
@media (min-width:640px){ .sko-curve-m{display:none!important} .sko-curve-d{display:block!important} }
.sko-pulse{animation:skoPulse 1.4s ease-in-out infinite}@keyframes skoPulse{0%,100%{opacity:.6}50%{opacity:1}}
@media (prefers-reduced-motion:reduce){.sko-pulse{animation:none}}
`;


export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Chargement" style={{ background: DARK_CARD_BG, minHeight: "100vh", marginBottom: -132, paddingBottom: 132 }}>
      <style>{CSS}</style>
      <div style={{ background: "rgba(255,255,255,.06)", borderBottom: "1px solid rgba(255,255,255,.10)" }}>
        <div style={{ padding: "0 16px", display: "flex", alignItems: "center", gap: 10, minHeight: 48 }}>
          <Skel dark w={34} h={34} r="50%" />
          <Skel dark w={140} h={12} />
          <span style={{ flex: 1 }} />
          <Skel dark w={54} h={18} />
        </div>
      </div>

      <div style={{ position: "relative", display: "flex", alignItems: "center", padding: "14px 16px 12px" }}>
        <div style={{ position: "absolute", left: "50%", top: "50%", transform: "translate(-50%,-50%)" }}>
          <Skel dark w={96} h={16} />
        </div>
        <div style={{ display: "flex", alignItems: "center", width: "100%", minHeight: 40 }}>
          <div style={{ marginLeft: "auto", width: 40, height: 40, borderRadius: "50%", background: "rgba(255,255,255,.10)", border: "1px solid rgba(255,255,255,.12)", boxSizing: "border-box" }} />
        </div>
      </div>

      <div className="page-shell">
        {/* Depuis le 04/12 : la courbe « Ta progression » (ProgressionCurve) : verdict centré, sous-titre, la courbe aux
            proportions du POC (358 × 176 sur mobile, 1000 × 236 sur desktop), puis l'encadré du conseil. */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, padding: "8px 4px 0" }}>
          <Skel dark w={250} h={30} r={8} />
                  </div>
        {/* Point AUJ. : arrivée du zoom entre onglets (lib/tabZoom.ts), là où tombe le vrai point quand aucun test n'est daté. */}
        <div className="sko-curve-m" style={{ position: "relative", marginTop: 36 }}>
        <div data-zoom="dot" aria-hidden style={{ position: "absolute", left: "57%", top: "37.5%", width: 30, height: 30, transform: "translate(-50%, -50%)" }} />
        <svg viewBox="0 0 358 196" style={{ display: "block", width: "100%", height: "auto" }}>
          <path className="sko-pulse" d="M14 110 L332 36 L332 52 L14 126 Z" fill="rgba(95,174,126,.13)" />
          <path d="M14 118 L332 44" stroke="rgba(255,255,255,.25)" strokeWidth={1.2} strokeDasharray="4 5" />
        </svg>
        </div>
        <div className="sko-curve-d" style={{ display: "none", position: "relative", marginTop: 52 }}>
        <div data-zoom="dot" aria-hidden style={{ position: "absolute", left: "59%", top: "37.8%", width: 30, height: 30, transform: "translate(-50%, -50%)" }} />
        <svg viewBox="0 0 1000 266" style={{ display: "block", width: "100%", height: "auto" }}>
          <path className="sko-pulse" d="M14 149 L974 50 L974 72 L14 171 Z" fill="rgba(95,174,126,.13)" />
          <path d="M14 160 L974 61" stroke="rgba(255,255,255,.25)" strokeWidth={1.2} strokeDasharray="4 5" />
        </svg>
        </div>
        <div style={{ maxWidth: 560, margin: "14px auto 0", padding: "14px 18px", borderRadius: RADIUS.card, background: "rgba(255,255,255,.045)", boxShadow: "inset 0 0 0 1px rgba(255,255,255,.08)", display: "flex", flexDirection: "column", alignItems: "center", gap: 10 }}>
          <Skel dark w={190} h={10} />
          <Skel dark w={260} h={13} />
          <Skel dark w={220} h={13} />
          <Skel dark w={130} h={34} r={12} />
        </div>
      </div>

      {/* Feuille « Tes objectifs » repliée (DestinationSheet, 140 px). */}
      <div className="sko-sheet" style={{ position: "fixed", left: 0, right: 0, bottom: 0, margin: "0 auto", maxWidth: "100vw", height: "calc(140px + env(safe-area-inset-bottom,0px))", background: "#fff", borderRadius: "28px 28px 0 0", boxShadow: "0 -12px 40px rgba(0,0,0,.25)", padding: "10px 16px 0", boxSizing: "border-box" }}>
        <span aria-hidden style={{ display: "block", width: 42, height: 5, borderRadius: RADIUS.pill, background: "rgba(0,0,0,.18)", margin: "2px auto 14px" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Skel w={110} h={13} />
          <Skel w={120} h={10} />
        </div>
      </div>
    </div>
  );
}
