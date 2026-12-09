"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { CLR, FS, FW, LS } from "@/lib/theme";

export default function JoinRedirect({ code, coachName }: { code: string; coachName: string | null }) {
  const router = useRouter();

  useEffect(() => {
    localStorage.setItem("coach_invite_code", code);
    router.replace("/register?role=athlete");
  }, [code, router]);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", minHeight: "100vh", background: CLR.page }}>
      <div style={{ textAlign: "center", padding: 24 }}>
        <div style={{ fontSize: FS.d1, marginBottom: 12 }}>⚡</div>
        <div style={{ fontSize: FS["3xl"], fontWeight: FW.black, letterSpacing: LS.tighter, color: CLR.ink, marginBottom: 6 }}>
          {coachName ? `Invitation de ${coachName}` : "Lien d'invitation ThePerfClub"}
        </div>
        <div style={{ fontSize: FS.md, color: CLR.text2 }}>Redirection en cours…</div>
      </div>
    </div>
  );
}
