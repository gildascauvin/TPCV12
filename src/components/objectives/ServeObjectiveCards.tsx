"use client";

import { useRouter, usePathname } from "next/navigation";
import { closeProgramSheet, rememberProgramReturn, OPEN_OBJECTIVE } from "@/lib/programSheet";
import posthog from "@/lib/ph";
import { mediaForLine, ytFrame } from "@/lib/exerciseDemos";
import { serveLine, type ProgramServe } from "@/lib/programServes";
import { Carousel } from "@/components/programs/ProgramStoreSections";
import { CLR, FS, FW, RADIUS, alpha } from "@/lib/theme";

/* « Il sert » sur la fiche d'un programme (P2, 24/11/2026, Gildas : « le composant des cartes d'objectif,
   qu'on peut ouvrir et ajouter directement ») : mêmes cartes photo que l'onglet Objectifs, en carrousel (comme les programmes sur la fiche d'un objectif). Tap sur la
   carte = sa fiche dans l'onglet Objectifs. 08/12 : plus de « + » / ✓ ni de limite de 3 : depuis P4 le sportif
   ne suit plus d'objectif (l'onglet montre les tests prévus), on y planifie le test depuis la fiche. */

const POOL: Record<string, string> = {
  backSquat: "powerlifting", frontSquat: "halterophilie", deadlift: "powerlifting", bench: "gym", pressOh: "gym",
  snatch: "halterophilie", cleanJerk: "halterophilie", cmjHeight: "pliometrie", sprint10m: "sprint", time5k: "course",
};

function photoFor(s: ProgramServe): string {
  const m = mediaForLine(s.label);
  if (m) return m.kind === "demo" ? ytFrame(m.items[0].yt) : m.src;
  return `/illustrations/${POOL[s.metric] ?? "groupe"}.jpg`;
}

export default function ServeObjectiveCards({ serves, programId }: { serves: ProgramServe[]; weeks?: number; programId?: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const openTest = (id: string) => {
    posthog.capture("program_serve_opened", { id });
    if (programId) rememberProgramReturn(programId); // en refermant la fiche du test, on revient sur ce programme
    closeProgramSheet();
    if (pathname === "/conseils") window.dispatchEvent(new CustomEvent(OPEN_OBJECTIVE, { detail: id.slice(7) }));
    else router.push(`/conseils?open=${id}`);
  };
  return (
    <Carousel itemWidth="200px" gap={12}>
      {serves.map(s => {
        const id = `metric:${s.metric}`;
        return (
          <div key={s.metric} style={{ position: "relative", width: "100%", height: 200, borderRadius: RADIUS.card, overflow: "hidden", background: CLR.ink, border: "1px solid rgba(0,0,0,.08)" }}>
            <button type="button" onClick={() => openTest(id)} aria-label={`Voir ${s.label}`}
              style={{ position: "absolute", inset: 0, border: 0, padding: 0, background: "none", color: "#fff", textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoFor(s)} alt="" loading="lazy" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover", filter: "grayscale(1) contrast(1.1) brightness(.5)" }} />
              <span style={{ position: "absolute", inset: 0, background: `linear-gradient(180deg,${alpha(CLR.night, 0.05)},${alpha(CLR.night, 0.35)} 45%,${alpha(CLR.night, 0.94)})` }} />
              <span style={{ position: "absolute", left: 12, right: 40, bottom: 12, display: "flex", flexDirection: "column", gap: 3 }}>
                <span style={{ fontSize: FS.lg, fontWeight: FW.heavy, lineHeight: 1.15 }}>{s.label}</span>
                <span style={{ fontSize: FS.sm, color: "rgba(255,255,255,.7)", lineHeight: 1.3 }}>{serveLine(s)}</span>
              </span>
              <span aria-hidden style={{ position: "absolute", right: 14, bottom: 14, fontSize: FS["2xl"], fontWeight: FW.bold, color: "rgba(255,255,255,.75)" }}>›</span>
            </button>
          </div>
        );
      })}
    </Carousel>
  );
}
