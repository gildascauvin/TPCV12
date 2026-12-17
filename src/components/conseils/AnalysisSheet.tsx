"use client";
/* Analyses Récupération / Charge en feuille (16/12, Gildas) : ouvertes depuis l'anneau de l'Accueil ou les tuiles de
   Progression, on les ferme et on retrouve l'écran d'où on vient. Le contenu est celui de prod (IndexCards). */
import { useState } from "react";
import SheetModal from "@/components/ui/SheetModal";
import { ChargeSection, RecuperationSection } from "@/components/conseils/HomeAnalyticsSections";
import AnalyticsCollecting from "@/components/conseils/AnalyticsCollecting";
import { analyticsReady } from "@/lib/demoAnalytics";
import { Skel } from "@/components/ui/Skeleton";
import { FONT, FS, FW, LS } from "@/lib/theme";
import type { ConseilsData } from "@/lib/conseilsData";

export type AnalysisKind = "recuperation" | "charge";
type SectionProps = Parameters<typeof RecuperationSection>[0];

export default function AnalysisSheet({ kind, data, onClose, perspective, physio = null, lockedHistory = null, notReady }: {
  kind: AnalysisKind; data: ConseilsData | null; onClose: () => void;
  perspective?: SectionProps["perspective"]; physio?: SectionProps["physio"];
  lockedHistory?: SectionProps["lockedHistory"];
  /** Affiché au-dessus de « données en cours » quand l'historique manque (ex. proposer la montre). */
  notReady?: React.ReactNode;
}) {
  const [rangeMode, setRangeMode] = useState<SectionProps["rangeMode"]>("week");
  const title = kind === "charge" ? "Charge" : "Récupération";
  const ready = !data || analyticsReady(data, kind === "charge" ? "charge" : "recup");
  const common = { rangeMode, onRangeModeChange: setRangeMode, perspective, physio, lockedHistory };
  return (
    <SheetModal dark label={title} onClose={onClose}>
      <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.heavy, letterSpacing: LS.tight, lineHeight: 1.15, margin: "0 0 8px" }}>{title}</div>
      {data ? (
        ready
          ? (kind === "charge" ? <ChargeSection key="charge" data={data} {...common} /> : <RecuperationSection key="recup" data={data} {...common} />)
          : <>{notReady}<AnalyticsCollecting data={data} group={kind === "charge" ? "charge" : "recup"} /></>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 12, padding: "12px 0" }}>
          <div style={{ display: "flex", justifyContent: "center" }}><Skel dark w={150} h={150} r="50%" /></div>
          {[0, 1, 2].map(i => <Skel key={i} dark h={78} r={20} />)}
        </div>
      )}
    </SheetModal>
  );
}
