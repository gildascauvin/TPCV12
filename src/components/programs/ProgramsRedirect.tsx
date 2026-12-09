"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { openProgramSheet, type ProgramSheetRequest } from "@/lib/programSheet";
import { CLR } from "@/lib/theme";

/* Anciennes pages /programmes et /coach/programmes (P4, 30/11/2026) : plus d'onglet, la bibliothèque vit dans la
   feuille du bandeau. Un lien externe, un favori ou un email y mène : on ouvre le Planning, feuille ouverte. */
export default function ProgramsRedirect({ req, to }: { req: ProgramSheetRequest; to: string }) {
  const router = useRouter();
  useEffect(() => { openProgramSheet(h => router.replace(h), req, to); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div style={{ minHeight: "100vh", background: CLR.night }} />;
}
