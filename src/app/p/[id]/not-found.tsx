import { CLR, FS, FW, LS, RADIUS, GRAD } from "@/lib/theme";
import { buttonStyle } from "@/components/ui/Button";
export default function ProgramNotFound() {
  return (
    <div style={{ minHeight: "100vh", background: CLR.page, display: "flex", alignItems: "center", justifyContent: "center", padding: 24 }}>
      <div style={{ textAlign: "center", maxWidth: 360 }}>
        <div style={{ fontSize: FS.d2, marginBottom: 16 }}>🏃</div>
        <div style={{ fontSize: FS["4xl"], fontWeight: FW.black, letterSpacing: LS.tighter, color: CLR.ink, marginBottom: 8 }}>
          Ce programme n&apos;est plus disponible
        </div>
        <div style={{ fontSize: FS.md, color: CLR.text2, lineHeight: 1.6, marginBottom: 28 }}>
          Le coach a peut-être désactivé le partage, ou ce lien n&apos;est plus valide.
        </div>
        <a
          href="/register"
          style={buttonStyle("primary", "lg")}
        >
          Créer un compte →
        </a>
      </div>
    </div>
  );
}
