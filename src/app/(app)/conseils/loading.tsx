import { Skel } from "@/components/ui/Skeleton";
import { DARK_CARD_BG } from "@/lib/theme";

/* Squelette de l'onglet Objectifs (01/12/2026, remplace celui de l'ancienne page Performance) : calqué sur
   ConseilsClient + ProgressionView. Header = bandeau d'activité 48 px + rangée 66 px (titre « Objectifs »
   centré, profil à droite). Les trois places d'objectif : côte à côte dès 640 px (cartes de 340 px), en
   carrousel sur téléphone (310 px de large, la suivante qui dépasse, points de pagination). Puis la feuille
   « Tes objectifs » repliée en bas (blanche, 140 px, largeur de sheetWidth). CSS seul. */
const CSS = `
.sko-rail{display:flex;gap:12px;overflow:hidden;margin:8px -16px 0;padding:6px calc(50% - 155px) 4px}
.sko-rail .sko-slot{flex:0 0 310px}
.sko-card{height:clamp(280px,calc(100dvh - 340px),560px)}
.sko-dots{display:flex}
.sko-sheet{width:100vw}
@media (min-width:640px){
  .sko-rail{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));margin:8px 0 0;padding:0}
  .sko-rail .sko-slot{flex:none}
  .sko-card{height:340px}
  .sko-dots{display:none}
  .sko-sheet{width:672px}
}
@media (min-width:1024px){ .sko-sheet{width:936px} }
`;

function ObjectiveCard() {
  return (
    <div className="sko-slot" style={{ padding: 5, borderRadius: 32, minWidth: 0, boxSizing: "border-box" }}>
      <div className="sko-card" style={{ position: "relative", borderRadius: 26, overflow: "hidden", background: "rgba(255,255,255,.05)" }}>
        <div style={{ position: "absolute", left: 21, top: 18 }}><Skel dark w={116} h={26} r={999} /></div>
        <div style={{ position: "absolute", right: 19, top: 19 }}><Skel dark w={40} h={40} r="50%" /></div>
        <div style={{ position: "absolute", left: 18, top: 62, display: "flex", flexDirection: "column", gap: 8 }}>
          <Skel dark w={96} h={13} />
          <Skel dark w={150} h={34} r={8} />
          <Skel dark w={92} h={10} />
        </div>
        {/* La trajectoire en bas de la carte. */}
        <div style={{ position: "absolute", left: 14, right: 14, bottom: 34 }}><Skel dark h={56} r={12} /></div>
      </div>
    </div>
  );
}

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
        <div className="sko-rail">
          <ObjectiveCard />
          <ObjectiveCard />
          {/* Place libre : « Suivre un test ». */}
          <div className="sko-slot" style={{ padding: 5, borderRadius: 32, minWidth: 0, boxSizing: "border-box" }}>
            <div className="sko-card" style={{ borderRadius: 26, border: "2px dashed rgba(255,255,255,.14)", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
              <Skel dark w={56} h={56} r="50%" />
              <Skel dark w={110} h={13} />
            </div>
          </div>
        </div>
        <div className="sko-dots" style={{ justifyContent: "center", gap: 6, marginTop: 14 }}>
          <span style={{ width: 18, height: 6, borderRadius: 3, background: "rgba(255,255,255,.35)" }} />
          <span style={{ width: 6, height: 6, borderRadius: 3, background: "rgba(255,255,255,.18)" }} />
          <span style={{ width: 6, height: 6, borderRadius: 3, background: "rgba(255,255,255,.18)" }} />
        </div>
      </div>

      {/* Feuille « Tes objectifs » repliée (DestinationSheet, 140 px). */}
      <div className="sko-sheet" style={{ position: "fixed", left: 0, right: 0, bottom: 0, margin: "0 auto", maxWidth: "100vw", height: "calc(140px + env(safe-area-inset-bottom,0px))", background: "#fff", borderRadius: "28px 28px 0 0", boxShadow: "0 -12px 40px rgba(0,0,0,.25)", padding: "10px 16px 0", boxSizing: "border-box" }}>
        <span aria-hidden style={{ display: "block", width: 42, height: 5, borderRadius: 999, background: "rgba(0,0,0,.18)", margin: "2px auto 14px" }} />
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <Skel w={110} h={13} />
          <Skel w={120} h={10} />
        </div>
      </div>
    </div>
  );
}
