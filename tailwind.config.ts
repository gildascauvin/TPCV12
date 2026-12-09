import type { Config } from "tailwindcss";
import { CLR, RADIUS, SHADOW } from "./src/lib/theme";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        ...CLR,
        bg: CLR.page,
        surface: "#ffffff",
        "accent-strong": CLR.accentStrong,
        "accent-dim": "rgba(212,64,0,0.10)",
        text: CLR.ink,
        "cal-dark": "#0d0d0d",
      },
      fontFamily: {
        sans: ["var(--font-dm-sans)", "Helvetica Neue", "sans-serif"],
      },
      borderRadius: {
        card: `${RADIUS.card}px`,
        block: `${RADIUS.block}px`,
        control: `${RADIUS.control}px`,
        chip: `${RADIUS.chip}px`,
        xl2: "18px",
        full: "9999px",
      },
      boxShadow: {
        card: SHADOW.card,
        cta: SHADOW.cta,
        "card-hover": "0 10px 28px rgba(0,0,0,0.08)",
        "cal-header": "0 16px 38px rgba(0,0,0,0.18)",
        "bottom-nav": "0 16px 38px rgba(0,0,0,0.28)",
      },
      backgroundImage: {
        "cal-header":
          "radial-gradient(circle at 18% 8%, rgba(255,255,255,.08), transparent 24%), linear-gradient(180deg,#050505 0%,#171717 58%,#101010 100%)",
        "bottom-nav": "linear-gradient(180deg,#222 0%,#111 100%)",
        "ai-card": "linear-gradient(135deg,#222622 0%,#3d443d 48%,#1d211e 100%)",
      },
    },
  },
  plugins: [],
};

export default config;
