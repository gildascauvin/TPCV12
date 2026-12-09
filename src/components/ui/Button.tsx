import type { ButtonHTMLAttributes, CSSProperties } from "react";
import { CLR, FS, FW, GRAD, RADIUS, SHADOW } from "@/lib/theme";

export type ButtonVariant = "primary" | "secondary" | "dark" | "ghost";
export type ButtonSize = "sm" | "md" | "lg";

const SIZE: Record<ButtonSize, CSSProperties> = {
  sm: { minHeight: 36, padding: "8px 14px", borderRadius: RADIUS.control, fontSize: FS.sm },
  md: { minHeight: 46, padding: "8px 20px", borderRadius: RADIUS.block, fontSize: FS.md },
  lg: { minHeight: 52, padding: "8px 22px", borderRadius: RADIUS.block, fontSize: FS.lg },
};

const VARIANT: Record<ButtonVariant, CSSProperties> = {
  primary: { background: GRAD.cta, color: "#fff", border: "none", boxShadow: SHADOW.cta },
  secondary: { background: "#fff", color: CLR.ink, border: `1px solid ${CLR.line}` },
  dark: { background: CLR.ink, color: "#fff", border: "none" },
  ghost: { background: "transparent", color: CLR.text2, border: "none" },
};

/** Style d'un bouton, pour un <a>, un <Link> ou un <button> déjà en place : { ...buttonStyle("primary", "md"), marginTop: 12 } */
export function buttonStyle(variant: ButtonVariant = "primary", size: ButtonSize = "md", opts: { full?: boolean; disabled?: boolean } = {}): CSSProperties {
  return {
    display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8,
    fontFamily: "inherit", fontWeight: FW.heavy, lineHeight: 1.1, textAlign: "center", textDecoration: "none",
    cursor: opts.disabled ? "default" : "pointer",
    ...SIZE[size], ...VARIANT[variant],
    ...(variant === "primary" && size === "sm" ? { boxShadow: SHADOW.ctaSm } : null),
    ...(opts.full ? { width: "100%" } : null),
    ...(opts.disabled ? { opacity: 0.55, boxShadow: "none" } : null),
  };
}

export default function Button({ variant = "primary", size = "md", full, style, disabled, type = "button", ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: ButtonVariant; size?: ButtonSize; full?: boolean;
}) {
  return <button type={type} disabled={disabled} style={{ ...buttonStyle(variant, size, { full, disabled }), ...style }} {...rest} />;
}
