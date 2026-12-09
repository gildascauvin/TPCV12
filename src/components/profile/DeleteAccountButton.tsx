"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isNativeApp } from "@/lib/nativeGoogleAuth";
import { isAndroidApp } from "@/lib/native";
import { CLR, FS, FW, RADIUS, SHADOW, alpha, FONT } from "@/lib/theme";

/* Suppression de compte (2026-10-01, exigée par Apple, guideline 5.1.1(v)). Lien discret en bas du
   profil → confirmation explicite → POST /api/account/delete → déconnexion. Un abonnement Apple ne
   peut pas être résilié par nous : la confirmation le rappelle dans l'app iOS. */
export default function DeleteAccountButton({ hasStripeSub }: { hasStripeSub: boolean }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const native = isNativeApp();

  async function confirmDelete() {
    setBusy(true); setError(null);
    const res = await fetch("/api/account/delete", { method: "POST" });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "La suppression n'a pas pu aboutir. Réessaie.");
      setBusy(false);
      return;
    }
    await createClient().auth.signOut().catch(() => {});
    window.location.href = "/login?deleted=1";
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        style={{ display: "block", margin: "18px auto 0", background: "none", border: "none", color: CLR.danger, fontSize: FS.base, fontWeight: FW.semibold, textDecoration: "underline", cursor: "pointer" }}
      >
        Supprimer mon compte
      </button>

      {open && (
        <div
          onClick={e => { if (e.target === e.currentTarget && !busy) setOpen(false); }}
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.6)", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, zIndex: 2147483300 }}
        >
          <div style={{ background: "#fff", borderRadius: RADIUS.card, padding: 24, maxWidth: 400, width: "100%", boxShadow: SHADOW.modal }}>
            <div style={{ fontFamily: FONT.display, fontSize: FS["4xl"], fontWeight: FW.heavy, color: CLR.ink, marginBottom: 10 }}>Supprimer ton compte ?</div>
            <div style={{ fontSize: FS.md, color: CLR.graphite, lineHeight: 1.55 }}>
              Ton compte et toutes tes données seront supprimés définitivement : séances, ressentis, données de ta montre, programmes, tests et vidéos. Si tu es coach, tes sportifs gardent leur propre compte mais ne seront plus liés à toi.
            </div>
            {hasStripeSub && (
              <div style={{ fontSize: FS.base, color: CLR.graphite, lineHeight: 1.5, marginTop: 10 }}>
                Ton abonnement souscrit sur le site sera résilié automatiquement.
              </div>
            )}
            {native && (
              <div style={{ fontSize: FS.base, color: CLR.danger, lineHeight: 1.5, marginTop: 10, padding: "10px 12px", background: alpha(CLR.danger, 0.06), borderRadius: RADIUS.control }}>
                {isAndroidApp()
                  ? <>Si tu t&apos;es abonné via Google Play, résilie aussi ton abonnement dans Play Store → ton profil → Paiements et abonnements : Google continuerait sinon de le facturer.</>
                  : <>Si tu t&apos;es abonné via l&apos;App Store, résilie aussi ton abonnement dans Réglages → ton nom → Abonnements : Apple continuerait sinon de le facturer.</>}
              </div>
            )}
            {error && <div style={{ fontSize: FS.base, color: CLR.danger, marginTop: 10 }}>{error}</div>}
            <div style={{ display: "flex", gap: 10, marginTop: 20 }}>
              <button type="button" onClick={() => setOpen(false)} disabled={busy}
                style={{ flex: 1, height: 46, borderRadius: RADIUS.block, border: "1px solid rgba(0,0,0,.12)", background: "#fff", color: CLR.graphite, fontSize: FS.md, fontWeight: FW.bold, cursor: "pointer" }}>
                Annuler
              </button>
              <button type="button" onClick={confirmDelete} disabled={busy}
                style={{ flex: 1, height: 46, borderRadius: RADIUS.block, border: "none", background: busy ? CLR.faint : CLR.danger, color: "#fff", fontSize: FS.md, fontWeight: FW.heavy, cursor: busy ? "default" : "pointer" }}>
                {busy ? "Suppression..." : "Supprimer définitivement"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
