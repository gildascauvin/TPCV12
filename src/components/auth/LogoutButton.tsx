"use client";

import { createClient } from "@/lib/supabase/client";
import { useRouter } from "next/navigation";
import { clearOfflineData } from "@/lib/offlineStore";
import { CLR, FS, FW, LS, RADIUS, alpha } from "@/lib/theme";

export default function LogoutButton() {
  const supabase = createClient();
  const router = useRouter();

  async function handleLogout() {
    await supabase.auth.signOut();
    await clearOfflineData().catch(() => {});
    router.push("/login");
  }

  return (
    <button
      onClick={handleLogout}
      style={{
        width: "100%", height: 48, borderRadius: RADIUS.block,
        border: `1px solid ${alpha(CLR.danger, 0.22)}`,
        background: CLR.surfaceAlt, color: CLR.danger,
        fontSize: FS.md, fontWeight: FW.bold, cursor: "pointer",
        letterSpacing: LS.snug,
      }}
    >
      Déconnexion
    </button>
  );
}
